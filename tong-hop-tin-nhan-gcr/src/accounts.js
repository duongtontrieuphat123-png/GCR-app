// src/accounts.js
// Quản lý tài khoản, session, tab và view.
// - Mỗi tài khoản có đúng 1 session: persist:acc_<accountId>
// - Mỗi tài khoản ở mỗi chế độ (Tin nhắn / Bình luận) là 1 WebContentsView riêng,
//   tạo khi mở lần đầu rồi giữ lại.

const { WebContentsView, session, shell, Menu, clipboard, app } = require('electron');
const path = require('path');
const crypto = require('crypto');
const store = require('./store');

const ADAPTERS = {
  instagram: require('./adapters/instagram'),
  tiktok: require('./adapters/tiktok'),
  zalo: require('./adapters/zalo'),
  threads: require('./adapters/threads'),
  generic: require('./adapters/generic'),
};
const PLATFORM_ORDER = ['instagram', 'tiktok', 'zalo', 'threads', 'generic'];
const DEFAULT_PLATFORMS = ['instagram', 'tiktok', 'zalo', 'threads'];
const MODES = ['messages', 'comments'];

// Tên miền đăng nhập: được phép mở cửa sổ phụ (đăng nhập bằng Google/Facebook/Apple...)
const AUTH_DOMAINS = [
  'accounts.google.com',
  'accounts.youtube.com',
  'facebook.com',
  'appleid.apple.com',
  'idmsa.apple.com',
];
// Link "trung gian" của nền tảng: chuyển hướng ra trang ngoài → mở bằng trình duyệt
const LINK_SHIM_HOSTS = ['l.instagram.com', 'l.facebook.com', 'lm.facebook.com', 'l.threads.com', 'l.threads.net'];

// "Chỉ tin nhắn": CSS ẩn những phần tử mà script dọn dẹp đã đánh dấu
const CLEAN_CSS =
  '[data-gcr-hidden]{display:none!important}' +
  '[data-gcr-ns~="m"]{margin-left:0!important}' +
  '[data-gcr-ns~="p"]{padding-left:0!important}' +
  '[data-gcr-ns~="l"]{left:0!important}' +
  '[data-gcr-ns~="mt"]{margin-top:0!important}' +
  '[data-gcr-ns~="pt"]{padding-top:0!important}' +
  '[data-gcr-ns~="t"]{top:0!important}' +
  '[data-gcr-ns~="mb"]{margin-bottom:0!important}' +
  '[data-gcr-ns~="pb"]{padding-bottom:0!important}' +
  '[data-gcr-ns~="b"]{bottom:0!important}' +
  '[data-gcr-ns~="tf"]{transform:none!important}' +
  '[data-gcr-panel]{width:min(680px,100%)!important;max-width:none!important}' +
  '#gcr-back{position:fixed;left:16px;top:14px;z-index:2147483647;background:#2563eb;color:#fff;' +
  'border-radius:8px;padding:8px 14px;font:600 14px "Segoe UI",Arial,sans-serif;cursor:pointer;' +
  'box-shadow:0 2px 8px rgba(0,0,0,.18);user-select:none}' +
  '#gcr-back:hover{background:#1d4ed8}' +
  '.gcr-dm{display:inline-block;margin:0 6px;padding:2px 10px;border-radius:999px;background:#2563eb;' +
  'color:#fff!important;font:600 12px/18px "Segoe UI",Arial,sans-serif;cursor:pointer;vertical-align:middle;' +
  'white-space:nowrap;user-select:none}' +
  '.gcr-dm:hover{background:#1d4ed8}' +
  '.gcr-dm.gcr-rest{background:#9ca3af}.gcr-dm.gcr-rest:hover{background:#6b7280}';
const CLEAN_WORLD = 1001; // thế giới riêng, trang web không thấy script này

const SIDEBAR_WIDTH = 248;
const RETRY_DELAY = 30 * 1000;
const MAX_RETRIES = 10;
const HANG_TIMEOUT = 30 * 1000;
const UNREAD_DROP_DELAY = 3000; // tránh số chưa đọc nhấp nháy khi trang đổi tiêu đề liên tục

let ctx = null; // { win, userAgent, onChange }
let list = []; // danh sách tài khoản
let mode = 'messages';
let activeId = null;
let overlay = false; // giao diện app đang mở hộp thoại → ẩn trang web
let rightWidth = 0; // [1B] bề rộng khung khách hàng bên phải (chỉ ở chế độ Tin nhắn)
let bottomHeight = { messages: 0, comments: 0 }; // [Bản 2] chiều cao thanh mẫu dưới trang web, theo chế độ
let convTimer = null;
const tabs = new Map(); // key "<id>|<mode>" → tab
const favicons = {}; // accountId → url
const configuredSessions = new Set();
let emitTimer = null;

// ---------------- tiện ích ----------------
function getAdapter(platform) {
  return ADAPTERS[platform] || ADAPTERS.generic;
}

function keyOf(id, m) {
  return `${id}|${m}`;
}

function findAccount(id) {
  return list.find((a) => a.id === id) || null;
}

function urlOf(acc, m) {
  return m === 'messages' ? acc.messagesUrl : acc.commentsUrl;
}

function isHttpUrl(u) {
  try {
    const p = new URL(u);
    return p.protocol === 'http:' || p.protocol === 'https:';
  } catch (_) {
    return false;
  }
}

function hostOf(u) {
  try {
    return new URL(u).hostname.toLowerCase();
  } catch (_) {
    return '';
  }
}

function hostMatches(host, domains) {
  return !!host && domains.some((d) => host === d || host.endsWith('.' + d));
}

// Lấy tên miền gốc gần đúng: chat.abc.com.vn → abc.com.vn
function baseDomain(host) {
  const parts = host.split('.').filter(Boolean);
  if (parts.length <= 2) return host;
  const sld = parts.slice(-2).join('.');
  const twoLevel = /^(com|net|org|edu|gov|co|ac)\.[a-z]{2}$/.test(sld);
  return parts.slice(twoLevel ? -3 : -2).join('.');
}

function platformDomains(acc) {
  const ad = getAdapter(acc.platform);
  const out = new Set(ad.domains || []);
  for (const u of [acc.messagesUrl, acc.commentsUrl]) {
    const h = hostOf(u);
    if (h) out.add(baseDomain(h));
  }
  return [...out];
}

function openExternal(url) {
  if (!isHttpUrl(url)) return; // chỉ http/https
  shell.openExternal(url).catch(() => {});
}

function newId() {
  let id;
  do {
    id = crypto.randomBytes(4).toString('hex');
  } while (list.some((a) => a.id === id));
  return id;
}

function sortList() {
  list.sort((a, b) => (a.order || 0) - (b.order || 0));
  list.forEach((a, i) => (a.order = i));
}

function save() {
  store.saveAccounts(list);
}

// ---------------- khởi tạo ----------------
function init(options) {
  ctx = options;

  // Dọn thư mục phiên đăng nhập của tài khoản đã xoá ở lần chạy trước
  const settings = store.getSettings();
  if (settings.pendingPartitionDeletes.length) {
    settings.pendingPartitionDeletes = settings.pendingPartitionDeletes.filter(
      (id) => !store.deletePartitionDir(id)
    );
    store.saveSettings(settings);
  }

  const saved = store.getAccounts();
  if (saved) {
    list = saved
      .filter((a) => a && typeof a.id === 'string' && /^[a-z0-9]+$/.test(a.id) && a.messagesUrl)
      .map((a) => ({
        id: a.id,
        name: String(a.name || 'Tài khoản'),
        platform: ADAPTERS[a.platform] ? a.platform : 'generic',
        messagesUrl: String(a.messagesUrl),
        commentsUrl: String(a.commentsUrl || ''),
        order: Number(a.order) || 0,
      }));
    sortList();
  } else {
    // Lần chạy đầu: tạo từ danh sách mặc định
    list = [];
    DEFAULT_PLATFORMS.forEach((p, i) => {
      const ad = getAdapter(p);
      list.push({
        id: newId(),
        name: ad.name,
        platform: p,
        messagesUrl: ad.messagesUrl,
        commentsUrl: ad.commentsUrl || '',
        order: i,
      });
    });
    save();
  }

  mode = 'messages';
  activeId = list.length ? list[0].id : null;
}

// Mở sẵn tab Tin nhắn của mọi tài khoản (để đếm chưa đọc và nhận thông báo).
// Tab Bình luận chỉ tạo khi người dùng mở lần đầu.
function startAll() {
  if (activeId) select(activeId, 'messages');
  let delay = 0;
  for (const acc of list) {
    if (acc.id === activeId) continue;
    delay += 1200;
    setTimeout(() => {
      if (findAccount(acc.id)) ensureTab(acc, 'messages');
    }, delay);
  }
}

// ---------------- session ----------------
function getSession(acc) {
  const ses = session.fromPartition('persist:acc_' + acc.id);
  if (!configuredSessions.has(ses)) {
    configuredSessions.add(ses);
    ses.setUserAgent(ctx.userAgent);
    // Từ chối mọi quyền, chỉ cho phép thông báo
    ses.setPermissionRequestHandler((_wc, permission, callback) => {
      callback(permission === 'notifications');
    });
    ses.setPermissionCheckHandler((_wc, permission) => permission === 'notifications');
    try {
      ses.setSpellCheckerEnabled(false);
    } catch (_) {}
  }
  return ses;
}

// ---------------- tab / view ----------------
function ensureTab(acc, m) {
  const key = keyOf(acc.id, m);
  if (tabs.has(key)) return tabs.get(key);
  const url = urlOf(acc, m);
  if (!url) return null;

  const view = new WebContentsView({
    webPreferences: {
      session: getSession(acc),
      preload: path.join(__dirname, '..', 'preload', 'channel.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      backgroundThrottling: false,
      spellcheck: false,
    },
  });
  view.setBackgroundColor('#ffffff');
  view.setVisible(false);
  ctx.win.contentView.addChildView(view);

  const tab = {
    key,
    accountId: acc.id,
    mode: m,
    view,
    wc: view.webContents,
    baseUrl: url,
    unread: 0, // số đọc được mới nhất
    shown: 0, // số đang hiển thị
    dropTimer: null,
    failCount: 0,
    retryTimer: null,
    hangTimer: null,
    navStartUrl: '',
    learnedPaths: new Set(), // đường dẫn tin nhắn tự tìm ra (Threads)
    learnedDone: false,
    pendingDm: null, // đang mở tin nhắn riêng với người bình luận
    conv: null, // [1B] khách đang chat đọc được từ trang { key, name }
    manual: null, // [1B] khách chọn tay / mở từ Danh sách khách { key, name, url, detKey }
    convBusy: false,
    convChangedAt: 0, // lúc khách đang chat đổi (đợi trang ổn định rồi mới đọc tin)
    lastScan: 0,
    findTimer: null,
    bounces: [],
  };
  try {
    const p = new URL(url).pathname.replace(/\/+$/, '');
    if (m === 'messages' && p) tab.learnedPaths.add(p);
  } catch (_) {}
  tabs.set(key, tab);
  wireTab(tab);
  tab.wc.loadURL(url).catch(() => {});
  layout();
  emit();
  return tab;
}

function destroyTab(tab) {
  clearTimeout(tab.dropTimer);
  clearTimeout(tab.retryTimer);
  clearTimeout(tab.hangTimer);
  clearInterval(tab.findTimer);
  try {
    ctx.win.contentView.removeChildView(tab.view);
  } catch (_) {}
  try {
    if (!tab.wc.isDestroyed()) tab.wc.close();
  } catch (_) {}
  tabs.delete(tab.key);
}

function tabsOf(accountId) {
  return [...tabs.values()].filter((t) => t.accountId === accountId);
}

function setUnread(tab, n) {
  n = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  tab.unread = n;
  if (n >= tab.shown) {
    clearTimeout(tab.dropTimer);
    tab.dropTimer = null;
    if (n !== tab.shown) {
      tab.shown = n;
      emit();
    }
  } else if (!tab.dropTimer) {
    tab.dropTimer = setTimeout(() => {
      tab.dropTimer = null;
      if (tab.unread < tab.shown) {
        tab.shown = tab.unread;
        emit();
      }
    }, UNREAD_DROP_DELAY);
  }
}

// ---------------- "Chỉ tin nhắn" / "Chỉ bình luận" ----------------
function messagesCfg(tab) {
  const acc = findAccount(tab.accountId);
  if (!acc) return null;
  const ad = getAdapter(acc.platform);
  return (tab.mode === 'messages' ? ad.messagesOnly : ad.commentsOnly) || null;
}

// 'ok' = được ở lại, 'home' = lỡ về trang chủ, 'external' = trang khác (mở bằng trình duyệt)
function messagesGuard(tab, url) {
  const cfg = messagesCfg(tab);
  if (!cfg) return 'ok';
  let u;
  try {
    u = new URL(url);
  } catch (_) {
    return 'ok';
  }
  if (!cfg.hosts.includes(u.hostname.toLowerCase())) return 'ok'; // trang đăng nhập, CDN...
  const p = u.pathname.replace(/\/+$/, '') || '/';
  if (tab.pendingDm && Date.now() < tab.pendingDm.until && p === tab.pendingDm.path) return 'ok';
  if ((cfg.allowExact || []).includes(p)) return 'ok';
  const prefixes = [...(cfg.allowPaths || []), ...tab.learnedPaths];
  if (prefixes.some((x) => p === x || p.startsWith(x + '/'))) return 'ok';
  if ((cfg.homePaths || []).includes(p)) return 'home';
  return cfg.allowOther ? 'ok' : 'external';
}

// Gửi trang về hộp thư (có chống lặp vô hạn)
function bounceToBase(tab) {
  const now = Date.now();
  tab.bounces = tab.bounces.filter((t) => now - t < 20000);
  if (tab.bounces.length >= 3) return;
  tab.bounces.push(now);
  if (!tab.wc.isDestroyed()) tab.wc.loadURL(tab.baseUrl).catch(() => {});
}

function backOrBase(tab) {
  const wc = tab.wc;
  if (wc.isDestroyed()) return;
  try {
    const nav = wc.navigationHistory;
    const i = nav.getActiveIndex();
    if (i > 0) {
      const prev = nav.getEntryAtIndex(i - 1);
      if (prev && messagesGuard(tab, prev.url) === 'ok') {
        nav.goToIndex(i - 1);
        // Không lùi được thì tải lại hộp thư
        setTimeout(() => {
          if (!wc.isDestroyed() && messagesGuard(tab, wc.getURL()) !== 'ok') bounceToBase(tab);
        }, 1000);
        return;
      }
    }
  } catch (_) {}
  bounceToBase(tab);
}

function applyCleanup(tab, fresh) {
  const cfg = messagesCfg(tab);
  const wc = tab.wc;
  if (!cfg || wc.isDestroyed()) return;
  if (fresh) wc.insertCSS(CLEAN_CSS).catch(() => {});
  wc.executeJavaScriptInIsolatedWorld(CLEAN_WORLD, [{ code: ADAPTERS.generic.buildCleanupScript(cleanupCfg(tab, cfg)) }])
    .then((r) => maybeLearn(tab, r))
    .catch(() => {});
  if (fresh && cfg.findMessagesLink && !tab.learnedDone) startFindPoll(tab);
}

function cleanupCfg(tab, cfg) {
  const pending = tab.pendingDm && Date.now() < tab.pendingDm.until ? tab.pendingDm : null;
  const rest = restUntilMap.get(tab.accountId) || 0;
  return Object.assign({}, cfg, {
    baseUrl: tab.baseUrl,
    dmOpen: pending ? cfg.dmOpen || null : null,
    restUntil: rest > Date.now() ? rest : 0,
  });
}

// [1.2.1] Giờ nghỉ của tài khoản → nút 💬 ở tab Bình luận hiện "Nghỉ còn m:ss"
const restUntilMap = new Map();
function setRestUntil(accountId, until) {
  if (until > Date.now()) restUntilMap.set(accountId, until);
  else restUntilMap.delete(accountId);
  const t = tabs.get(keyOf(accountId, 'comments'));
  if (t && !t.wc.isDestroyed()) applyCleanup(t, false);
}

// ---------------- Nút "Nhắn tin" ở tab Bình luận ----------------
// Script trong trang báo bằng cách đi tới /__gcr_dm__/<tên>, app chặn lại rồi
// chuyển sang tab Tin nhắn, mở trang cá nhân người đó và tự bấm nút "Message".
function dmUserFromUrl(url) {
  try {
    const m = new URL(url).pathname.match(/^\/__gcr_dm__\/([^/]+)\/?$/);
    if (!m) return '';
    const user = decodeURIComponent(m[1]);
    return /^[A-Za-z0-9._]{1,30}$/.test(user) ? user : '';
  } catch (_) {
    return '';
  }
}

function startDm(fromTab, user) {
  const acc = findAccount(fromTab.accountId);
  if (!acc) return;
  const dm = (getAdapter(acc.platform).messagesOnly || {}).dmOpen;
  if (!dm) return;
  select(acc.id, 'messages');
  const tab = ensureTab(acc, 'messages');
  if (!tab) return;
  let origin;
  try {
    origin = new URL(tab.baseUrl).origin;
  } catch (_) {
    return;
  }
  const path = dm.profilePath.replace('{u}', user).replace(/\/+$/, '');
  tab.pendingDm = { user, path, until: Date.now() + 30000 };
  tab.wc.loadURL(origin + path + (dm.profilePath.endsWith('/') ? '/' : '')).catch(() => {});
}

function clearPendingDm(tab, url) {
  if (!tab.pendingDm) return;
  let p = '';
  try {
    p = new URL(url).pathname.replace(/\/+$/, '') || '/';
  } catch (_) {}
  if (Date.now() > tab.pendingDm.until || (p !== tab.pendingDm.path && messagesGuard(tab, url) === 'ok')) {
    tab.pendingDm = null;
  }
}

// Threads: thử tìm link "Tin nhắn" ở trang chủ trong 30 giây
function startFindPoll(tab) {
  clearInterval(tab.findTimer);
  let tries = 0;
  tab.findTimer = setInterval(() => {
    tries += 1;
    let path = '';
    try {
      path = new URL(tab.wc.getURL()).pathname;
    } catch (_) {}
    if (tab.wc.isDestroyed() || tab.learnedDone || tries > 15 || path !== '/') {
      clearInterval(tab.findTimer);
      return;
    }
    tab.wc
      .executeJavaScriptInIsolatedWorld(CLEAN_WORLD, [
        { code: 'window.__gcrClean ? window.__gcrClean.run() : null' },
      ])
      .then((r) => maybeLearn(tab, r))
      .catch(() => {});
  }, 2000);
}

function maybeLearn(tab, r) {
  const p = r && typeof r.messagesPath === 'string' ? r.messagesPath : '';
  if (!p || p === '/' || !p.startsWith('/') || tab.learnedDone || tab.wc.isDestroyed()) return;
  let cur;
  try {
    cur = new URL(tab.wc.getURL());
  } catch (_) {
    return;
  }
  const acc = findAccount(tab.accountId);
  if (!acc || cur.pathname !== '/') return;
  tab.learnedDone = true;
  clearInterval(tab.findTimer);
  tab.learnedPaths.add(p);
  const url = cur.origin + p;
  acc.messagesUrl = url; // nhớ lại cho lần sau
  tab.baseUrl = url;
  save();
  tab.wc.loadURL(url).catch(() => {});
}

// Hai kiểu tham số của Electron (cũ: event, url, ... / mới: event có .url)
function navArgs(e, url, isInPlace, isMainFrame) {
  return {
    url: (e && e.url) || url || '',
    isMainFrame: e && typeof e.isMainFrame === 'boolean' ? e.isMainFrame : isMainFrame !== false,
  };
}

function wireTab(tab) {
  const wc = tab.wc;
  const acc = () => findAccount(tab.accountId);

  // Đếm chưa đọc từ tiêu đề trang
  wc.on('page-title-updated', (_e, title) => {
    const a = acc();
    if (a) setUnread(tab, getAdapter(a.platform).parseUnread(title));
    checkConversation(tab);
  });

  wc.on('page-favicon-updated', (_e, list) => {
    const f = (list || []).find((u) => /^https:\/\//i.test(u));
    if (!f) return;
    if (tab.mode === 'messages' || !favicons[tab.accountId]) {
      if (favicons[tab.accountId] !== f) {
        favicons[tab.accountId] = f;
        emit();
      }
    }
  });

  // Mở cửa sổ mới (target=_blank, window.open)
  wc.setWindowOpenHandler(({ url }) => {
    const a = acc();
    if (!a) return { action: 'deny' };
    if (url === 'about:blank' || hostMatches(hostOf(url), AUTH_DOMAINS)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 720,
          autoHideMenuBar: true,
          parent: ctx.win,
          webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
        },
      };
    }
    if (!isHttpUrl(url)) return { action: 'deny' };
    if (hostMatches(hostOf(url), platformDomains(a)) && !LINK_SHIM_HOSTS.includes(hostOf(url))) {
      const g = messagesGuard(tab, url);
      if (g === 'external') openExternal(url);
      if (g !== 'ok') return { action: 'deny' };
      // Link nội bộ cùng nền tảng → mở ngay trong tab này
      setImmediate(() => {
        if (!wc.isDestroyed()) wc.loadURL(url).catch(() => {});
      });
      return { action: 'deny' };
    }
    openExternal(url);
    return { action: 'deny' };
  });

  // Cửa sổ phụ (đăng nhập): nếu đi ra trang lạ thì mở bằng trình duyệt và đóng cửa sổ phụ
  wc.on('did-create-window', (child) => {
    child.setMenu(null);
    const cwc = child.webContents;
    cwc.setWindowOpenHandler(({ url }) => {
      openExternal(url);
      return { action: 'deny' };
    });
    cwc.on('will-navigate', (e, url) => {
      const a = acc();
      const u = navArgs(e, url).url;
      const h = hostOf(u);
      if (!a || hostMatches(h, AUTH_DOMAINS) || hostMatches(h, platformDomains(a))) return;
      e.preventDefault();
      openExternal(u);
      if (!child.isDestroyed()) child.close();
    });
  });

  // Điều hướng trong tab: chỉ cho phép trong nền tảng + trang đăng nhập
  wc.on('will-navigate', (e, url) => {
    const a = acc();
    const u = navArgs(e, url).url;
    if (!a) return;
    const dmUser = hostMatches(hostOf(u), platformDomains(a)) ? dmUserFromUrl(u) : '';
    if (dmUser) {
      e.preventDefault();
      // [1.2.1] main.js đếm số lần mở chat, nhắc nghỉ nếu cần, rồi mới mở
      if (ctx && ctx.onDmRequest) ctx.onDmRequest(tab.accountId, dmUser, () => startDm(tab, dmUser));
      else startDm(tab, dmUser);
      return;
    }
    if (!isHttpUrl(u)) {
      e.preventDefault();
      return;
    }
    const h = hostOf(u);
    if (hostMatches(h, AUTH_DOMAINS)) return;
    if (hostMatches(h, platformDomains(a))) {
      // Chế độ Tin nhắn: không cho rời khỏi phần tin nhắn
      const g = messagesGuard(tab, u);
      if (g === 'ok') return;
      e.preventDefault();
      if (g === 'external') openExternal(u);
      return;
    }
    e.preventDefault();
    openExternal(u);
  });

  // Trang đổi địa chỉ mà không tải lại (Instagram, TikTok làm vậy khi bấm menu)
  wc.on('did-navigate-in-page', (e, url, isMainFrame) => {
    if (isMainFrame === false) return;
    clearPendingDm(tab, url);
    checkConversation(tab);
    const g = messagesGuard(tab, url);
    if (g === 'external') openExternal(url);
    if (g !== 'ok') setImmediate(() => backOrBase(tab));
    else applyCleanup(tab, false);
  });

  wc.on('dom-ready', () => applyCleanup(tab, true));

  wc.on('did-start-navigation', (e, url, isInPlace, isMainFrame) => {
    const n = navArgs(e, url, isInPlace, isMainFrame);
    if (n.isMainFrame && !isInPlace) tab.navStartUrl = n.url;
  });

  // Link trung gian (l.instagram.com...) chuyển ra trang ngoài → mở bằng trình duyệt
  wc.on('will-redirect', (e, url, isInPlace, isMainFrame) => {
    const a = acc();
    const n = navArgs(e, url, isInPlace, isMainFrame);
    if (!a || !n.isMainFrame) return;
    if (!LINK_SHIM_HOSTS.includes(hostOf(tab.navStartUrl))) return;
    const h = hostOf(n.url);
    if (hostMatches(h, platformDomains(a)) && !LINK_SHIM_HOSTS.includes(h)) return;
    e.preventDefault();
    openExternal(n.url);
  });

  // ---- Tự tải lại khi lỗi / treo ----
  wc.on('did-navigate', (_e, url, httpResponseCode) => {
    if (httpResponseCode > 0) {
      tab.failCount = 0;
      clearTimeout(tab.retryTimer);
      tab.retryTimer = null;
    }
    clearPendingDm(tab, url);
    checkConversation(tab);
    // Ví dụ đăng nhập xong trang tự về Trang chủ → đưa về hộp thư
    if (messagesGuard(tab, url) !== 'ok') setImmediate(() => bounceToBase(tab));
  });

  wc.on('did-fail-load', (_e, errorCode, _desc, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return; // -3: bị huỷ, không phải lỗi
    if (tab.retryTimer || tab.failCount >= MAX_RETRIES) return;
    tab.failCount += 1;
    const target = isHttpUrl(validatedURL) ? validatedURL : tab.baseUrl;
    tab.retryTimer = setTimeout(() => {
      tab.retryTimer = null;
      if (!wc.isDestroyed()) wc.loadURL(target).catch(() => {});
    }, RETRY_DELAY);
  });

  wc.on('render-process-gone', (_e, details) => {
    if (details && details.reason === 'clean-exit') return;
    setTimeout(() => {
      if (!wc.isDestroyed()) wc.reload();
    }, 1500);
  });

  wc.on('unresponsive', () => {
    clearTimeout(tab.hangTimer);
    tab.hangTimer = setTimeout(() => {
      tab.hangTimer = null;
      if (wc.isDestroyed()) return;
      try {
        wc.forcefullyCrashRenderer();
      } catch (_) {}
      setTimeout(() => {
        if (!wc.isDestroyed()) wc.reload();
      }, 1000);
    }, HANG_TIMEOUT);
  });

  wc.on('responsive', () => {
    clearTimeout(tab.hangTimer);
    tab.hangTimer = null;
  });

  // ---- Phím tắt trong trang ----
  wc.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    const k = String(input.key || '').toLowerCase();
    const ctrl = input.control || input.meta;
    if (k === 'f5' || (ctrl && k === 'r')) {
      e.preventDefault();
      reloadTab(tab);
    } else if (ctrl && (k === '=' || k === '+')) {
      e.preventDefault();
      wc.setZoomLevel(Math.min(wc.getZoomLevel() + 0.5, 5));
    } else if (ctrl && k === '-') {
      e.preventDefault();
      wc.setZoomLevel(Math.max(wc.getZoomLevel() - 0.5, -3));
    } else if (ctrl && k === '0') {
      e.preventDefault();
      wc.setZoomLevel(0);
    } else if (k === 'f12' && !app.isPackaged) {
      e.preventDefault();
      wc.toggleDevTools();
    }
  });

  // ---- Menu chuột phải trong trang (chép/dán) ----
  wc.on('context-menu', (_e, p) => {
    const items = [];
    if (p.linkURL && isHttpUrl(p.linkURL)) {
      items.push(
        { label: 'Mở link bằng trình duyệt', click: () => openExternal(p.linkURL) },
        { label: 'Chép link', click: () => clipboard.writeText(p.linkURL) },
        { type: 'separator' }
      );
    }
    if (p.mediaType === 'image' && p.srcURL) {
      items.push({ label: 'Chép ảnh', click: () => wc.copyImageAt(p.x, p.y) }, { type: 'separator' });
    }
    const ef = p.editFlags || {};
    if (p.isEditable) {
      items.push(
        { label: 'Cắt', enabled: !!ef.canCut, click: () => wc.cut() },
        { label: 'Chép', enabled: !!ef.canCopy, click: () => wc.copy() },
        { label: 'Dán', enabled: !!ef.canPaste, click: () => wc.paste() },
        { label: 'Chọn tất cả', click: () => wc.selectAll() },
        { type: 'separator' }
      );
    } else if (p.selectionText && p.selectionText.trim()) {
      items.push({ label: 'Chép', click: () => wc.copy() }, { type: 'separator' });
    }
    const nav = wc.navigationHistory;
    items.push(
      {
        label: 'Quay lại',
        enabled: nav ? nav.canGoBack() : false,
        click: () => nav && nav.goBack(),
      },
      { label: 'Tải lại trang', click: () => reloadTab(tab) }
    );
    Menu.buildFromTemplate(items).popup({ window: ctx.win });
  });
}

function reloadTab(tab) {
  const wc = tab.wc;
  if (wc.isDestroyed()) return;
  tab.failCount = 0;
  clearTimeout(tab.retryTimer);
  tab.retryTimer = null;
  const u = wc.getURL();
  if (!u || u.startsWith('chrome-error:') || u === 'about:blank') wc.loadURL(tab.baseUrl).catch(() => {});
  else wc.reload();
}

// ---------------- bố cục ----------------
function layout() {
  if (!ctx || !ctx.win || ctx.win.isDestroyed()) return;
  const [w, h] = ctx.win.getContentSize();
  const right = mode === 'messages' ? rightWidth : 0;
  const bounds = {
    x: SIDEBAR_WIDTH,
    y: 0,
    width: Math.max(0, w - SIDEBAR_WIDTH - right),
    height: Math.max(0, h - (activeId ? bottomHeight[mode] || 0 : 0)),
  };
  const activeKey = activeId && !overlay ? keyOf(activeId, mode) : null;
  for (const t of tabs.values()) {
    t.view.setBounds(bounds);
    t.view.setVisible(t.key === activeKey);
  }
}

function setOverlay(on) {
  overlay = !!on;
  layout();
  if (!overlay) focusActive();
}

function focusActive() {
  const t = activeId ? tabs.get(keyOf(activeId, mode)) : null;
  if (t && !t.wc.isDestroyed()) t.wc.focus();
}

// ---------------- [1B] khách đang chat ----------------
function setBottomHeight(h) {
  const fix = (v) => Math.max(0, Math.min(400, Math.round(Number(v) || 0)));
  bottomHeight = typeof h === 'object' && h ? { messages: fix(h.messages), comments: fix(h.comments) } : { messages: fix(h), comments: fix(h) };
  layout();
}

// Trang đang hiện (tài khoản + chế độ đang mở) – để dán tin nhắn mẫu / ảnh
function getActiveWebContents() {
  if (!activeId) return null;
  const t = tabs.get(keyOf(activeId, mode));
  return t && !t.wc.isDestroyed() ? t.wc : null;
}

function setRightWidth(px) {
  rightWidth = Math.max(0, Math.min(600, Math.round(Number(px) || 0)));
  layout();
}

function sameConv(a, b) {
  return (!a && !b) || (a && b && a.key === b.key && a.name === b.name);
}

// Gọi adapter.getCurrentConversation() rồi báo cho main nếu khách đổi
function checkConversation(tab) {
  if (!tab || tab.mode !== 'messages' || tab.convBusy || tab.wc.isDestroyed()) return;
  const acc = findAccount(tab.accountId);
  if (!acc) return;
  tab.convBusy = true;
  Promise.resolve(getAdapter(acc.platform).getCurrentConversation(tab.wc))
    .catch(() => null)
    .then((r) => {
      tab.convBusy = false;
      const next = r && r.key ? { key: String(r.key).slice(0, 200), name: String(r.name || '').slice(0, 80) } : null;
      // Khách chọn tay: giữ tới khi đổi trang hoặc trang mở hội thoại khác
      if (tab.manual) {
        const url = tab.wc.isDestroyed() ? '' : tab.wc.getURL();
        const detKey = next ? next.key : null;
        if (url !== tab.manual.url || (detKey && detKey !== tab.manual.detKey && detKey !== tab.manual.key)) {
          tab.manual = null;
        }
      }
      if (!sameConv(tab.conv, next)) {
        if (!tab.conv || !next || tab.conv.key !== next.key) tab.convChangedAt = Date.now();
        tab.conv = next;
        if (ctx && ctx.onConversation) ctx.onConversation(tab.accountId);
      }
      scanMessages(tab);
    });
}

// [1B+] Đọc tin nhắn đang hiện để tìm Tên/SĐT/Địa chỉ của khách (chỉ tab đang mở,
// đợi 2,5 giây sau khi đổi hội thoại để khỏi lẫn tin của hội thoại trước)
function scanMessages(tab) {
  // [1.2.1] Tắt "Tự điền SĐT, địa chỉ" → không đọc nội dung tin nhắn
  if (ctx && ctx.readMessages && !ctx.readMessages()) return;
  if (!tab.conv || tab.manual || overlay || mode !== 'messages' || activeId !== tab.accountId) return;
  const now = Date.now();
  if (now - tab.convChangedAt < 2500 || now - tab.lastScan < 2500) return;
  tab.lastScan = now;
  const acc = findAccount(tab.accountId);
  if (!acc) return;
  const conv = tab.conv;
  Promise.resolve(getAdapter(acc.platform).getVisibleMessages(tab.wc))
    .catch(() => [])
    .then((msgs) => {
      // hội thoại vẫn là hội thoại lúc bắt đầu đọc?
      if (!tab.conv || tab.conv.key !== conv.key || !Array.isArray(msgs) || !msgs.length) return;
      if (ctx && ctx.onMessages) ctx.onMessages(tab.accountId, conv, msgs);
    });
}

function startConversationPolling() {
  clearInterval(convTimer);
  // Kiểm tra lại mỗi 2 giây khi tab Tin nhắn đang mở
  convTimer = setInterval(() => {
    if (mode !== 'messages' || !activeId || overlay) return;
    const t = tabs.get(keyOf(activeId, 'messages'));
    if (t) checkConversation(t);
  }, 2000);
}

// Khách đang hiện ở khung khách hàng (của tài khoản đang mở, chế độ Tin nhắn)
function getActiveConversation() {
  if (mode !== 'messages' || !activeId) return null;
  const t = tabs.get(keyOf(activeId, 'messages'));
  if (!t) return null;
  if (t.manual) return { accountId: activeId, key: t.manual.key, name: t.manual.name, source: 'manual' };
  if (t.conv) return { accountId: activeId, key: t.conv.key, name: t.conv.name, source: 'page' };
  return null;
}

// Chọn khách bằng tay (khi app không nhận ra) hoặc mở từ Danh sách khách
function setManualConversation(accountId, key, name, navigate) {
  const acc = findAccount(accountId);
  if (!acc) return false;
  select(accountId, 'messages');
  const t = ensureTab(acc, 'messages');
  if (!t) return false;
  const url = navigate ? getAdapter(acc.platform).conversationUrl(key) : null;
  if (url) {
    t.manual = null;
    t.conv = { key, name };
    t.wc.loadURL(url).catch(() => {});
  } else {
    t.manual = { key, name, url: t.wc.getURL(), detKey: t.conv ? t.conv.key : null };
  }
  if (ctx && ctx.onConversation) ctx.onConversation(accountId);
  return true;
}

// ---------------- thao tác ----------------
function eligible(acc, m) {
  return !!(acc && urlOf(acc, m));
}

function select(id, m) {
  if (m && MODES.includes(m)) mode = m;
  const acc = findAccount(id);
  if (!eligible(acc, mode)) {
    emit();
    return false;
  }
  activeId = id;
  ensureTab(acc, mode);
  layout();
  focusActive();
  emit();
  if (ctx && ctx.onConversation) ctx.onConversation(id);
  return true;
}

function setMode(m) {
  if (!MODES.includes(m)) return;
  mode = m;
  let acc = findAccount(activeId);
  if (!eligible(acc, mode)) {
    acc = list.find((a) => eligible(a, mode)) || null;
    if (acc) activeId = acc.id;
  }
  if (acc && eligible(acc, mode)) ensureTab(acc, mode);
  layout();
  focusActive();
  emit();
  if (ctx && ctx.onConversation) ctx.onConversation(activeId);
}

function cleanUrl(u, label, required) {
  u = String(u || '').trim();
  if (!u) {
    if (required) throw new Error(`Cần nhập ${label}.`);
    return '';
  }
  let p;
  try {
    p = new URL(u);
  } catch (_) {
    throw new Error(`${label} không hợp lệ.`);
  }
  if (p.protocol !== 'https:') throw new Error(`${label} phải bắt đầu bằng https://`);
  return p.toString();
}

function cleanName(name) {
  name = String(name || '').replace(/\s+/g, ' ').trim();
  if (!name) throw new Error('Cần nhập tên tài khoản.');
  if (name.length > 60) throw new Error('Tên tối đa 60 ký tự.');
  return name;
}

function add(data) {
  try {
    data = data || {};
    const platform = ADAPTERS[data.platform] ? data.platform : 'generic';
    const ad = getAdapter(platform);
    const name = cleanName(data.name);
    const messagesUrl = cleanUrl(data.messagesUrl || ad.messagesUrl, 'URL tin nhắn', true);
    const commentsUrl = cleanUrl(data.commentsUrl, 'URL bình luận', false);
    const acc = {
      id: newId(),
      name,
      platform,
      messagesUrl,
      commentsUrl,
      order: list.length,
    };
    list.push(acc);
    save();
    select(acc.id, eligible(acc, mode) ? mode : 'messages');
    return { ok: true, id: acc.id };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function rename(id, name) {
  try {
    const acc = findAccount(id);
    if (!acc) throw new Error('Không tìm thấy tài khoản.');
    acc.name = cleanName(name);
    save();
    emit();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function reorder(ids) {
  if (!Array.isArray(ids) || ids.length !== list.length) return;
  const set = new Set(ids);
  if (set.size !== list.length || !list.every((a) => set.has(a.id))) return;
  ids.forEach((id, i) => (findAccount(id).order = i));
  sortList();
  save();
  emit();
}

function reload(id) {
  for (const t of tabsOf(id)) reloadTab(t);
}

async function clearSessionData(acc) {
  const ses = getSession(acc);
  try {
    await ses.clearStorageData();
  } catch (_) {}
  try {
    await ses.clearCache();
  } catch (_) {}
  try {
    await ses.clearAuthCache();
  } catch (_) {}
}

// Đăng xuất: xoá dữ liệu session → cả tab Tin nhắn và Bình luận cùng đăng xuất
async function logout(id) {
  const acc = findAccount(id);
  if (!acc) return;
  const own = tabsOf(id);
  for (const t of own) {
    if (!t.wc.isDestroyed()) await t.wc.loadURL('about:blank').catch(() => {});
  }
  await clearSessionData(acc);
  for (const t of own) {
    setUnread(t, 0);
    t.failCount = 0;
    if (!t.wc.isDestroyed()) t.wc.loadURL(t.baseUrl).catch(() => {});
  }
  emit();
}

// Xoá tài khoản: đóng view, xoá session, xoá khỏi danh sách
async function remove(id) {
  const acc = findAccount(id);
  if (!acc) return;
  for (const t of tabsOf(id)) destroyTab(t);
  await clearSessionData(acc);
  list = list.filter((a) => a.id !== id);
  delete favicons[id];
  sortList();
  save();

  const settings = store.getSettings();
  if (!settings.pendingPartitionDeletes.includes(id)) settings.pendingPartitionDeletes.push(id);
  store.saveSettings(settings);

  if (activeId === id) {
    const next = list.find((a) => eligible(a, mode)) || list[0] || null;
    activeId = next ? next.id : null;
    if (next && eligible(next, mode)) ensureTab(next, mode);
  }
  layout();
  emit();
}

// Tìm tài khoản + chế độ theo webContents (dùng cho thông báo)
function findByWebContents(wc) {
  for (const t of tabs.values()) {
    if (t.wc === wc) {
      const acc = findAccount(t.accountId);
      if (acc) return { account: acc, mode: t.mode };
    }
  }
  return null;
}

// ---------------- trạng thái cho giao diện ----------------
function shownOf(id, m) {
  const t = tabs.get(keyOf(id, m));
  return t ? t.shown : 0;
}

function getState() {
  const accounts = list.map((a) => ({
    id: a.id,
    name: a.name,
    platform: a.platform,
    messagesUrl: a.messagesUrl,
    commentsUrl: a.commentsUrl,
    order: a.order,
    favicon: favicons[a.id] || '',
    color: getAdapter(a.platform).color,
    unread: { messages: shownOf(a.id, 'messages'), comments: shownOf(a.id, 'comments') },
  }));
  const totals = { messages: 0, comments: 0 };
  for (const a of accounts) {
    totals.messages += a.unread.messages;
    totals.comments += a.unread.comments;
  }
  return {
    version: app.getVersion(),
    mode,
    activeId,
    sidebarWidth: SIDEBAR_WIDTH,
    accounts,
    totals,
    platforms: PLATFORM_ORDER.map((p) => {
      const ad = getAdapter(p);
      return { id: p, name: ad.name, messagesUrl: ad.messagesUrl, commentsUrl: ad.commentsUrl || '' };
    }),
  };
}

function emit() {
  if (emitTimer) return;
  emitTimer = setTimeout(() => {
    emitTimer = null;
    if (ctx && ctx.onChange) ctx.onChange(getState());
  }, 50);
}

function accountName(id) {
  const a = findAccount(id);
  return a ? a.name : '(tài khoản đã xoá)';
}

module.exports = {
  SIDEBAR_WIDTH,
  setRestUntil,
  setRightWidth,
  setBottomHeight,
  getActiveWebContents,
  startConversationPolling,
  getActiveConversation,
  setManualConversation,
  accountName,
  getMode: () => mode,
  init,
  startAll,
  getState,
  select,
  setMode,
  add,
  rename,
  reorder,
  reload,
  logout,
  remove,
  setOverlay,
  layout,
  findAccount,
  findByWebContents,
  getAdapter,
};
