// main.js – khởi động, cửa sổ, khay hệ thống, IPC
const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  ipcMain,
  Notification,
  nativeImage,
  nativeTheme,
  dialog,
} = require('electron');
const path = require('path');

const PRODUCT_NAME = 'Tổng hợp tin nhắn GCR';
const APP_ID = 'vn.gcr.tonghoptinnhan';
const ICON_PNG = path.join(__dirname, 'ui', 'icon.png');
const TRAY_PNG = path.join(__dirname, 'ui', 'tray.png');

// Thư mục dữ liệu cố định, tên không dấu cho dễ sao lưu: %APPDATA%\TongHopTinNhanGCR
app.setPath('userData', path.join(app.getPath('appData'), 'TongHopTinNhanGCR'));

const store = require('./src/store');
const accounts = require('./src/accounts');
const labels = require('./src/labels');
const customers = require('./src/customers');
const { extractInfo } = require('./src/extract');
const templates = require('./src/templates');
const { pasteItems } = require('./src/paste');
const safety = require('./src/safety');
const fs = require('fs');

// [Bản 2] chiều cao thanh tin nhắn mẫu / ảnh mẫu (chế độ Bình luận không có hàng ảnh)
const TOOLBAR_OPEN = { messages: 112, comments: 52 };
const TOOLBAR_CLOSED = { messages: 34, comments: 34 };

const PANEL_OPEN = 300; // [1B] bề rộng khung khách hàng
const PANEL_CLOSED = 36;
const RULE_CHECK_EVERY = 60 * 60 * 1000; // kiểm tra quy tắc tự đổi nhãn mỗi 1 giờ

// User agent giống Chrome bản mới trên Windows (theo bản Chromium của Electron)
const CHROME_MAJOR = String(process.versions.chrome || '140').split('.')[0];
const USER_AGENT = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROME_MAJOR}.0.0.0 Safari/537.36`;
app.userAgentFallback = USER_AGENT;

let win = null;
let tray = null;
let quitting = false;
let settings = null;
let lastTotal = 0;
let custWin = null; // cửa sổ "Danh sách khách"
const liveNotifications = []; // giữ tham chiếu để sự kiện click không bị mất

// ---------------- chỉ cho chạy 1 bản ----------------
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());
  app.whenReady().then(start);
}

app.on('before-quit', () => {
  quitting = true;
});

app.on('window-all-closed', () => {
  // Không thoát: app vẫn chạy dưới khay
});

// Chặn mọi webContents mở cửa sổ/điều hướng ngoài ý muốn (phòng hờ)
app.on('web-contents-created', (_e, contents) => {
  contents.on('will-attach-webview', (ev) => ev.preventDefault());
});

function start() {
  app.setAppUserModelId(app.isPackaged ? APP_ID : process.execPath);
  nativeTheme.themeSource = 'light'; // theme luôn sáng
  Menu.setApplicationMenu(null);

  store.init(app.getPath('userData'));
  settings = store.getSettings();
  safety.init(settings);
  initAutoStart();
  labels.load();
  customers.load();
  templates.load();

  createWindow();
  createTray();

  accounts.init({
    win,
    userAgent: USER_AGENT,
    onChange: (state) => {
      if (win && !win.isDestroyed()) win.webContents.send('ui:state', state);
      updateTrayTooltip(state.totals.messages + state.totals.comments);
    },
    onConversation: () => pushCustomer(),
    // [1.2.1] bấm 💬 ở tab Bình luận → đếm, nhắc nghỉ nếu cần, rồi mới mở chat
    onDmRequest: (accountId, user, proceed) => handleDmRequest(accountId, proceed),
    // [1.2.1] công tắc "Tự điền SĐT, địa chỉ từ tin nhắn"
    readMessages: () => safety.get().extractOn,
    // [1B+] tự thu thập Tên/SĐT/Địa chỉ từ tin nhắn của khách
    onMessages: (accountId, conv, msgs) => {
      const info = extractInfo(msgs);
      const r = customers.applyExtracted(accountId, conv.key, conv.name, info);
      if (r.prompted && settings.customerPanelCollapsed) {
        // đang thu gọn khung → mở ra để nhắc nhân viên chọn nhãn
        settings.customerPanelCollapsed = false;
        store.saveSettings(settings);
        accounts.setRightWidth(PANEL_OPEN);
      }
      if (r.changed) pushCustomer();
    },
  });
  accounts.setRightWidth(settings.customerPanelCollapsed ? PANEL_CLOSED : PANEL_OPEN);
  accounts.setBottomHeight(settings.toolbarCollapsed ? TOOLBAR_CLOSED : TOOLBAR_OPEN);

  registerIpc();

  // Quy tắc tự đổi nhãn: khi khởi động và mỗi 1 giờ
  runRules();
  setInterval(runRules, RULE_CHECK_EVERY);
  accounts.startConversationPolling();

  win.webContents.once('did-finish-load', () => {
    accounts.startAll();
  });

  // [Chừa cho bản 4] API cục bộ cho AI trên máy (chỉ 127.0.0.1, có token, chỉ đọc).
  // Mặc định TẮT: settings.localApi.enabled = false. Chưa khởi động gì ở đây.
}

// ---------------- [Bản 2] tin nhắn mẫu / ảnh mẫu ----------------
function toolbarPayload() {
  return Object.assign(templates.view(), {
    collapsed: !!settings.toolbarCollapsed,
    heights: { open: TOOLBAR_OPEN, closed: TOOLBAR_CLOSED },
  });
}

function pushToolbar() {
  if (win && !win.isDestroyed()) win.webContents.send('tpl:changed', toolbarPayload());
}

function tplOk(fn) {
  try {
    const r = fn();
    pushToolbar();
    return { ok: true, info: r && r.errors && r.errors.length ? r.errors.join('\n') : '' };
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
}

// Dán vào trang đang mở. Ảnh chỉ dùng ở chế độ Tin nhắn.
async function pasteToActive(items, imagesOnlyInMessages) {
  if (imagesOnlyInMessages && accounts.getMode() !== 'messages') {
    return { ok: false, error: 'Gửi ảnh chỉ dùng ở chế độ Tin nhắn.' };
  }
  const wc = accounts.getActiveWebContents();
  if (!wc) return { ok: false, error: 'Hãy mở một tài khoản trước.' };
  if (!items.length) return { ok: false, error: 'Không có gì để dán.' };
  const r = await pasteItems(wc, items);
  if (r.copyFailed) return { ok: false, error: 'Không chép được vào clipboard, hãy thử lại.' };
  if (r.noBox) return { ok: false, copied: true, error: 'Đã chép, hãy bấm vào ô chat rồi bấm Ctrl+V' };
  if (r.ok < r.total) return { ok: true, copied: true, warn: 'Đã chép, hãy bấm Ctrl+V' };
  return { ok: true };
}

function imagePathsOnly(paths) {
  return (Array.isArray(paths) ? paths : [])
    .map(String)
    .filter((p) => store.IMAGE_EXT.includes(path.extname(p).toLowerCase()))
    .filter((p) => {
      try {
        return fs.statSync(p).isFile();
      } catch (_) {
        return false;
      }
    })
    .slice(0, 10);
}

async function pickImages(title) {
  const r = await dialog.showOpenDialog(win, {
    title,
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Ảnh', extensions: store.IMAGE_EXT.map((e) => e.slice(1)) }],
  });
  return r.canceled ? [] : imagePathsOnly(r.filePaths);
}

// ---------------- [1B] khách hàng & nhãn ----------------
function runRules() {
  try {
    if (customers.applyRules() > 0) pushCustomer();
  } catch (_) {}
}

// Dữ liệu cho khung khách hàng bên phải
function customerPayload() {
  const conv = accounts.getActiveConversation();
  const state = accounts.getState();
  const acc = state.accounts.find((a) => a.id === state.activeId);
  let customer = null;
  if (conv) {
    customers.updateDetectedName(conv.accountId, conv.key, conv.source === 'page' ? conv.name : '');
    customer = customers.view(customers.find(conv.accountId, conv.key), accounts.accountName);
  }
  return {
    mode: state.mode,
    collapsed: !!settings.customerPanelCollapsed,
    panelOpen: PANEL_OPEN,
    panelClosed: PANEL_CLOSED,
    account: acc ? { id: acc.id, name: acc.name } : null,
    conversation: conv,
    customer,
    labels: labels.getAll().labels,
  };
}

function customerList() {
  return {
    customers: customers.all().map((c) => customers.view(c, accounts.accountName)),
    labels: labels.getAll().labels,
    rules: labels.getAll().rules,
    accounts: accounts.getState().accounts.map((a) => ({ id: a.id, name: a.name })),
  };
}

let pushTimer = null;
function pushCustomer() {
  if (pushTimer) return;
  pushTimer = setTimeout(() => {
    pushTimer = null;
    if (win && !win.isDestroyed()) win.webContents.send('ui:customer', customerPayload());
    if (custWin && !custWin.isDestroyed()) custWin.webContents.send('cust:changed', customerList());
  }, 60);
}

function openCustomersWindow() {
  if (custWin && !custWin.isDestroyed()) {
    custWin.show();
    custWin.focus();
    return;
  }
  custWin = new BrowserWindow({
    width: 1080,
    height: 720,
    minWidth: 760,
    minHeight: 480,
    parent: win,
    title: 'Danh sách khách',
    icon: ICON_PNG,
    backgroundColor: '#ffffff',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload', 'ui.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });
  custWin.setMenu(null);
  custWin.webContents.on('will-navigate', (e) => e.preventDefault());
  custWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  custWin.loadFile(path.join(__dirname, 'ui', 'customers.html'));
  custWin.on('closed', () => {
    custWin = null;
  });
}

function ok(fn) {
  try {
    const r = fn();
    pushCustomer();
    // chỉ trả về dữ liệu gọn, có thể gửi qua IPC
    const out = { ok: true };
    if (r && r.label && typeof r.label === 'object') out.label = { id: r.label.id, name: r.label.name, color: r.label.color };
    return out;
  } catch (err) {
    return { ok: false, error: String((err && err.message) || err) };
  }
}

// ---------------- cửa sổ ----------------
function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 900,
    minHeight: 560,
    show: false,
    title: PRODUCT_NAME,
    icon: ICON_PNG,
    backgroundColor: '#ffffff',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload', 'ui.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  win.loadFile(path.join(__dirname, 'ui', 'index.html'));

  // Khởi động: hiện cửa sổ luôn
  win.once('ready-to-show', () => {
    win.maximize();
    win.show();
  });

  // Giao diện app không được điều hướng hay mở cửa sổ
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  win.on('resize', () => accounts.layout());
  win.on('maximize', () => accounts.layout());
  win.on('unmaximize', () => accounts.layout());
  win.on('restore', () => accounts.layout());
  win.on('focus', () => win.flashFrame(false));

  // Bấm X → thu xuống khay
  win.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    win.hide();
    if (!settings.trayHintShown && tray) {
      settings.trayHintShown = true;
      store.saveSettings(settings);
      try {
        tray.displayBalloon({
          title: PRODUCT_NAME,
          content: 'App vẫn đang chạy dưới khay hệ thống để nhận tin nhắn. Muốn tắt hẳn: chuột phải biểu tượng → Thoát.',
        });
      } catch (_) {}
    }
  });
}

function showWindow() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  if (!win.isVisible()) win.show();
  win.focus();
  accounts.layout();
}

// ---------------- khay hệ thống ----------------
function createTray() {
  tray = new Tray(nativeImage.createFromPath(TRAY_PNG));
  tray.setToolTip(PRODUCT_NAME);
  tray.on('click', showWindow);
  tray.on('double-click', showWindow);
  buildTrayMenu();
}

function buildTrayMenu() {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    { label: 'Mở', click: showWindow },
    {
      label: app.isPackaged ? 'Tự chạy khi bật máy' : 'Tự chạy khi bật máy (chỉ khi đã cài)',
      type: 'checkbox',
      checked: getAutoStart(),
      enabled: app.isPackaged,
      click: (item) => {
        setAutoStart(item.checked);
        buildTrayMenu();
      },
    },
    { type: 'separator' },
    { label: `Phiên bản ${app.getVersion()}`, enabled: false },
    { type: 'separator' },
    {
      label: 'Thoát',
      click: () => {
        quitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

function updateTrayTooltip(total) {
  if (!tray) return;
  tray.setToolTip(total > 0 ? `${PRODUCT_NAME} – ${total} chưa đọc` : PRODUCT_NAME);
}

// ---------------- tự chạy khi bật máy ----------------
function getAutoStart() {
  if (!app.isPackaged) return false;
  return app.getLoginItemSettings().openAtLogin;
}

function setAutoStart(on) {
  if (!app.isPackaged) return;
  app.setLoginItemSettings({ openAtLogin: !!on });
}

function initAutoStart() {
  // Mặc định bật ở lần chạy đầu tiên của bản đã cài
  if (app.isPackaged && !settings.autoStartInitialized) {
    setAutoStart(true);
    settings.autoStartInitialized = true;
    store.saveSettings(settings);
  }
}

// ---------------- thông báo Windows ----------------
function showNotification(sender, data) {
  const found = accounts.findByWebContents(sender);
  if (!found || !Notification.isSupported()) return;
  const { account, mode } = found;
  const title = `[${account.name}] ${String(data.title || '').trim() || 'Có thông báo mới'}`.slice(0, 250);
  const body = String(data.body || '').slice(0, 500);
  const notifId = Number(data.id);

  const n = new Notification({ title, body, silent: false, icon: ICON_PNG });
  n.on('click', () => {
    showWindow();
    accounts.select(account.id, mode);
    if (!sender.isDestroyed() && Number.isInteger(notifId)) sender.send('ch:notification-click', notifId);
  });
  n.show();
  liveNotifications.push(n);
  if (liveNotifications.length > 30) liveNotifications.shift();

  if (win && !win.isFocused()) win.flashFrame(true);
}

// ---------------- IPC ----------------
function fromUi(e) {
  if (win && !win.isDestroyed() && e.sender === win.webContents) return true;
  return !!(custWin && !custWin.isDestroyed() && e.sender === custWin.webContents);
}

function registerIpc() {
  ipcMain.handle('ui:get-state', (e) => (fromUi(e) ? accounts.getState() : null));

  ipcMain.on('ui:select', (e, id) => {
    if (fromUi(e)) accounts.select(String(id));
  });

  ipcMain.on('ui:set-mode', (e, mode) => {
    if (fromUi(e)) accounts.setMode(String(mode));
  });

  ipcMain.handle('ui:add-account', (e, data) => {
    if (!fromUi(e)) return { ok: false, error: 'Không hợp lệ' };
    return accounts.add(data && typeof data === 'object' ? data : {});
  });

  ipcMain.handle('ui:rename-account', (e, id, name) => {
    if (!fromUi(e)) return { ok: false, error: 'Không hợp lệ' };
    return accounts.rename(String(id), String(name));
  });

  ipcMain.on('ui:reorder', (e, ids) => {
    if (fromUi(e) && Array.isArray(ids)) accounts.reorder(ids.map(String));
  });

  ipcMain.on('ui:overlay', (e, on) => {
    if (fromUi(e)) accounts.setOverlay(!!on);
  });

  ipcMain.on('ui:account-menu', (e, id) => {
    if (fromUi(e)) showAccountMenu(String(id));
  });

  // Số trên taskbar: giao diện vẽ sẵn ảnh, main chỉ gắn vào
  ipcMain.on('ui:badge', (e, dataUrl, total) => {
    if (!fromUi(e)) return;
    total = Number(total) || 0;
    lastTotal = total;
    try {
      if (total > 0 && typeof dataUrl === 'string' && dataUrl.startsWith('data:image/png;base64,')) {
        win.setOverlayIcon(nativeImage.createFromDataURL(dataUrl), `${total} chưa đọc`);
      } else {
        win.setOverlayIcon(null, '');
      }
    } catch (_) {}
    updateTrayTooltip(lastTotal);
  });

  // ---- [1B] khung khách hàng ----
  ipcMain.handle('ui:customer-get', (e) => (fromUi(e) ? customerPayload() : null));

  ipcMain.on('ui:panel-collapse', (e, collapsed) => {
    if (!fromUi(e)) return;
    settings.customerPanelCollapsed = !!collapsed;
    store.saveSettings(settings);
    accounts.setRightWidth(collapsed ? PANEL_CLOSED : PANEL_OPEN);
    pushCustomer();
  });

  ipcMain.handle('ui:customer-label', (e, labelId) => {
    if (!fromUi(e)) return { ok: false, error: 'Không hợp lệ' };
    return ok(() => {
      const conv = accounts.getActiveConversation();
      if (!conv) throw new Error('Chưa nhận ra khách – hãy nhập tên trước.');
      customers.setLabelFor(conv.accountId, conv.key, conv.name, labelId ? String(labelId) : null);
    });
  });

  // Sửa tên/SĐT. Chưa nhận ra khách thì tạo khách theo tên nhập tay.
  ipcMain.handle('ui:customer-edit', (e, input) => {
    if (!fromUi(e)) return { ok: false, error: 'Không hợp lệ' };
    return ok(() => {
      input = input && typeof input === 'object' ? input : {};
      let conv = accounts.getActiveConversation();
      if (!conv) {
        const state = accounts.getState();
        if (state.mode !== 'messages' || !state.activeId) throw new Error('Hãy mở một tài khoản ở chế độ Tin nhắn.');
        const name = String(input.name || '').trim();
        if (!name) throw new Error('Cần nhập tên khách.');
        const key = 'n:' + customers.normName(name);
        accounts.setManualConversation(state.activeId, key, name, false);
        conv = { accountId: state.activeId, key, name };
      }
      customers.edit(conv.accountId, conv.key, conv.name, input);
    });
  });

  // [1B+] xác nhận thông tin tự điền / dùng gợi ý / tắt nhắc chọn nhãn
  const withActive = (fn) =>
    ok(() => {
      const conv = accounts.getActiveConversation();
      const c = conv ? customers.find(conv.accountId, conv.key) : null;
      if (!c) throw new Error('Chưa có thông tin khách.');
      fn(c);
    });
  ipcMain.handle('ui:customer-confirm', (e) => (fromUi(e) ? withActive((c) => customers.confirmAuto(c)) : { ok: false }));
  ipcMain.handle('ui:customer-use', (e, field) =>
    fromUi(e) ? withActive((c) => customers.useSuggestion(c, String(field))) : { ok: false }
  );
  ipcMain.handle('ui:customer-dismiss', (e) => (fromUi(e) ? withActive((c) => customers.dismissPrompt(c)) : { ok: false }));

  // ---- [1B] Danh sách khách + Quản lý nhãn ----
  ipcMain.on('ui:open-customers', (e) => {
    if (fromUi(e)) openCustomersWindow();
  });
  ipcMain.handle('cust:list', (e) => (fromUi(e) ? customerList() : null));
  ipcMain.handle('cust:open', (e, id) => {
    if (!fromUi(e)) return { ok: false };
    const c = customers.byId(String(id));
    if (!c || !accounts.findAccount(c.accountId)) return { ok: false, error: 'Tài khoản của khách này đã bị xoá.' };
    showWindow();
    accounts.setManualConversation(c.accountId, c.key, c.name, true);
    pushCustomer();
    return { ok: true };
  });
  ipcMain.handle('cust:update', (e, id, input) =>
    fromUi(e) ? ok(() => customers.editById(String(id), input && typeof input === 'object' ? input : {})) : { ok: false }
  );
  ipcMain.handle('cust:set-label', (e, id, labelId) =>
    fromUi(e) ? ok(() => customers.setLabelById(String(id), labelId ? String(labelId) : null)) : { ok: false }
  );
  ipcMain.handle('labels:add', (e, name, color) =>
    fromUi(e) ? ok(() => ({ label: labels.add(String(name), String(color || '')) })) : { ok: false }
  );
  ipcMain.handle('labels:rename', (e, id, name) =>
    fromUi(e) ? ok(() => labels.rename(String(id), String(name))) : { ok: false }
  );
  ipcMain.handle('labels:color', (e, id, color) =>
    fromUi(e) ? ok(() => labels.setColor(String(id), String(color))) : { ok: false }
  );
  ipcMain.handle('labels:remove', (e, id) =>
    fromUi(e)
      ? ok(() => {
          customers.clearLabel(String(id)); // bỏ nhãn khỏi khách trước (có ghi nhật ký)
          labels.remove(String(id));
        })
      : { ok: false }
  );

  // ---- [Bản 2] tin nhắn mẫu / ảnh mẫu ----
  ipcMain.handle('tpl:get', (e) => (fromUi(e) ? toolbarPayload() : null));
  ipcMain.on('tpl:collapse', (e, on) => {
    if (!fromUi(e)) return;
    settings.toolbarCollapsed = !!on;
    store.saveSettings(settings);
    accounts.setBottomHeight(on ? TOOLBAR_CLOSED : TOOLBAR_OPEN);
    pushToolbar();
  });
  ipcMain.handle('tpl:paste-text', async (e, id) => {
    if (!fromUi(e)) return { ok: false };
    const t = templates.getText(String(id));
    if (!t) return { ok: false, error: 'Không tìm thấy mẫu.' };
    // [1.2.1] nhiều cách viết (---) + tự đổi câu chữ khi dán 1 mẫu nhiều lần
    return pasteToActive([{ type: 'text', text: safety.textForPaste(t.id, t.content) }], false);
  });
  ipcMain.handle('tpl:paste-image', async (e, id) => {
    if (!fromUi(e)) return { ok: false };
    const p = templates.imagePath(String(id));
    if (!p) return { ok: false, error: 'Không tìm thấy ảnh.' };
    return pasteToActive([{ type: 'image', path: p }], true);
  });
  ipcMain.handle('tpl:pick-and-paste', async (e) => {
    if (!fromUi(e)) return { ok: false };
    if (accounts.getMode() !== 'messages') return { ok: false, error: 'Gửi ảnh chỉ dùng ở chế độ Tin nhắn.' };
    const paths = await pickImages('Chọn ảnh gửi cho khách');
    if (!paths.length) return { ok: true, cancelled: true };
    return pasteToActive(paths.map((p) => ({ type: 'image', path: p })), true);
  });
  ipcMain.handle('tpl:paste-files', async (e, paths) => {
    if (!fromUi(e)) return { ok: false };
    const list = imagePathsOnly(paths);
    if (!list.length) return { ok: false, error: 'Chỉ kéo thả được file ảnh (JPG, PNG, WEBP, GIF, BMP).' };
    return pasteToActive(list.map((p) => ({ type: 'image', path: p })), true);
  });
  ipcMain.handle('tpl:add-text', (e, name, content) =>
    fromUi(e) ? tplOk(() => templates.addText(String(name), String(content))) : { ok: false }
  );
  ipcMain.handle('tpl:update-text', (e, id, name, content) =>
    fromUi(e) ? tplOk(() => templates.updateText(String(id), String(name), String(content))) : { ok: false }
  );
  ipcMain.handle('tpl:remove-text', (e, id) => (fromUi(e) ? tplOk(() => templates.removeText(String(id))) : { ok: false }));
  ipcMain.handle('tpl:reorder-texts', (e, ids) =>
    fromUi(e) && Array.isArray(ids) ? tplOk(() => templates.reorderTexts(ids.map(String))) : { ok: false }
  );
  ipcMain.handle('tpl:add-images', async (e) => {
    if (!fromUi(e)) return { ok: false };
    const paths = await pickImages('Chọn ảnh để thêm vào Ảnh mẫu');
    if (!paths.length) return { ok: true, cancelled: true };
    return tplOk(() => templates.addImages(paths));
  });
  ipcMain.handle('tpl:rename-image', (e, id, name) =>
    fromUi(e) ? tplOk(() => templates.renameImage(String(id), String(name))) : { ok: false }
  );
  ipcMain.handle('tpl:remove-image', (e, id) => (fromUi(e) ? tplOk(() => templates.removeImage(String(id))) : { ok: false }));
  ipcMain.handle('tpl:reorder-images', (e, ids) =>
    fromUi(e) && Array.isArray(ids) ? tplOk(() => templates.reorderImages(ids.map(String))) : { ok: false }
  );

  // ---- [1.2.1] An toàn ----
  ipcMain.handle('safety:get', (e) => (fromUi(e) ? safety.get() : null));
  ipcMain.handle('safety:set', (e, input) => {
    if (!fromUi(e)) return { ok: false };
    try {
      return { ok: true, safety: safety.set(input && typeof input === 'object' ? input : {}) };
    } catch (err) {
      return { ok: false, error: String((err && err.message) || err) };
    }
  });

  // Thông báo từ trang nền tảng
  ipcMain.on('ch:notify', (e, data) => {
    if (!data || typeof data !== 'object') return;
    showNotification(e.sender, data);
  });
}

// ---------------- [1.2.1] nhắc nghỉ khi mở chat từ bình luận ----------------
let dmDialogOpen = false;
const restTimers = new Map();

function fmtMinutes(n) {
  n = Math.round(Number(n) || 0);
  if (n < 60) return `${n} phút`;
  const h = Math.floor(n / 60);
  const m = n % 60;
  return m ? `${h} tiếng ${m} phút` : `${h} tiếng`;
}

function fmtRemain(ms) {
  const s = Math.max(1, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function sendToast(msg, kind) {
  if (win && !win.isDestroyed()) win.webContents.send('ui:toast', { msg: String(msg), kind: kind || '' });
}

function startRest(acc, minutes, kind) {
  const until = safety.startRest(acc.id, minutes, kind);
  accounts.setRestUntil(acc.id, until);
  clearTimeout(restTimers.get(acc.id));
  restTimers.set(
    acc.id,
    setTimeout(() => {
      restTimers.delete(acc.id);
      if (safety.restUntil(acc.id)) return;
      accounts.setRestUntil(acc.id, 0);
      const msg = `Hết giờ nghỉ ở "${acc.name}", nhắn tiếp được rồi.`;
      sendToast(msg, 'ok');
      if (win && !win.isFocused() && Notification.isSupported()) {
        new Notification({ title: PRODUCT_NAME, body: msg, silent: true, icon: ICON_PNG }).show();
      }
    }, until - Date.now() + 200)
  );
}

function endRest(acc) {
  safety.endRest(acc.id);
  accounts.setRestUntil(acc.id, 0);
  clearTimeout(restTimers.get(acc.id));
  restTimers.delete(acc.id);
}

async function handleDmRequest(accountId, proceed) {
  const acc = accounts.findAccount(accountId);
  if (!acc || dmDialogOpen) return;
  const open = () => {
    safety.recordOpen(acc.id);
    proceed();
  };
  const c = safety.check(acc.id);
  if (!c) return open();

  let title;
  let detail;
  let restLabel;
  let restMin = 0;
  if (c.kind === 'rest') {
    title = 'Đang nghỉ 1 xíu';
    detail = `Còn ${fmtRemain(c.remainMs)} nữa là hết giờ nghỉ ở "${acc.name}".`;
    restLabel = 'Tiếp tục nghỉ';
  } else if (c.kind === 'day') {
    restMin = c.rest;
    title = 'Hôm nay nhắn nhiều rồi';
    detail =
      `Đã mở ${c.count} cuộc nhắn mới hôm nay trên "${acc.name}". ` +
      `Nhắn quá nhiều trong ngày dễ bị Instagram/TikTok tạm chặn. Nghỉ ${fmtMinutes(restMin)} rồi nhắn tiếp nhé.`;
    restLabel = `Nghỉ 1 xíu (${fmtMinutes(restMin)})`;
  } else {
    restMin = c.rest;
    title = 'Đang nhắn hơi nhanh';
    detail =
      `Đã mở ${c.count} cuộc nhắn mới trong ${c.minutes} phút trên "${acc.name}". ` +
      `Nhắn dồn dập dễ bị Instagram/TikTok tạm chặn. Nghỉ ${fmtMinutes(restMin)} cho an toàn nhé.`;
    restLabel = `Nghỉ 1 xíu (${fmtMinutes(restMin)})`;
  }

  dmDialogOpen = true;
  let r;
  try {
    showWindow();
    r = await dialog.showMessageBox(win, {
      type: 'warning',
      title,
      message: title,
      detail,
      buttons: ['Vẫn mở', restLabel],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
    });
  } finally {
    dmDialogOpen = false;
  }
  if (r.response === 0) {
    if (c.kind === 'rest') endRest(acc);
    else safety.acknowledge(acc.id, c.kind);
    open();
  } else if (c.kind !== 'rest') {
    startRest(acc, restMin, c.kind);
    sendToast(`Đang nghỉ ${fmtMinutes(restMin)} ở "${acc.name}".`);
  }
}

// ---------------- menu chuột phải trên tài khoản ----------------
function showAccountMenu(id) {
  const acc = accounts.findAccount(id);
  if (!acc) return;
  const menu = Menu.buildFromTemplate([
    { label: 'Đổi tên', click: () => win.webContents.send('ui:rename-request', id) },
    { label: 'Tải lại', click: () => accounts.reload(id) },
    { type: 'separator' },
    { label: 'Đăng xuất', click: () => confirmLogout(acc) },
    { label: 'Xoá tài khoản', click: () => confirmRemove(acc) },
  ]);
  menu.popup({ window: win });
}

async function confirmLogout(acc) {
  const r = await dialog.showMessageBox(win, {
    type: 'warning',
    title: 'Đăng xuất',
    message: `Đăng xuất "${acc.name}"?`,
    detail: 'Cả tab Tin nhắn và tab Bình luận của tài khoản này sẽ bị đăng xuất. Bạn sẽ phải đăng nhập lại.',
    buttons: ['Đăng xuất', 'Huỷ'],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  });
  if (r.response === 0) await accounts.logout(acc.id);
}

async function confirmRemove(acc) {
  const r = await dialog.showMessageBox(win, {
    type: 'warning',
    title: 'Xoá tài khoản',
    message: `Xoá tài khoản "${acc.name}" khỏi app?`,
    detail: 'Phiên đăng nhập của tài khoản này cũng bị xoá. Tài khoản trên nền tảng vẫn còn nguyên, chỉ là không còn hiện trong app.',
    buttons: ['Xoá', 'Huỷ'],
    defaultId: 1,
    cancelId: 1,
    noLink: true,
  });
  if (r.response === 0) await accounts.remove(acc.id);
}
