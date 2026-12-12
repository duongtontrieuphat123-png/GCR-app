// src/adapters/generic.js
// Adapter mặc định (nền tảng "Khác") và các hàm dùng chung cho mọi adapter.
// Giao diện trang web đổi thì chỉ cần sửa file adapter tương ứng.

// Đọc số chưa đọc dạng "(3) ..." hoặc "(99+) ..." trong tiêu đề trang
function parseTitleCount(title) {
  const m = String(title || '').match(/\((\d{1,4})\+?\)/);
  return m ? parseInt(m[1], 10) : 0;
}

// ---------------------------------------------------------------------------
// "Chỉ tin nhắn" / "Chỉ bình luận": đoạn script chạy trong trang (thế giới riêng,
// trang web không thấy được) để ẩn phần thừa. Script chỉ ĐÁNH DẤU phần tử bằng
// thuộc tính data-gcr-*, còn CSS ẩn do app chèn vào. Không đọc/gửi nội dung đi đâu.
// Hàm này được chuyển thành chuỗi nên KHÔNG được dùng biến bên ngoài.
//
// Các mục cấu hình (đặt trong adapter, mục messagesOnly / commentsOnly):
//   navLinks, navSelectors : link nhận diện thanh menu bên trái cần ẩn
//   topBar                 : { links, texts, selectors } nhận diện thanh trên cùng cần ẩn
//   hideTexts              : ẩn khối chứa dòng chữ này (chuỗi hoặc { text, maxHeight })
//   hideSelectors          : ẩn thẳng theo CSS selector
//   clickOpen              : { paths, labels } tự bấm nút (ví dụ trái tim Thông báo)
//   panel                  : { titles, maxWidth } chỉ giữ lại khung có tiêu đề này
//   rowFilter              : { keep, drop } ẩn các dòng thông báo không phải bình luận
//   backButton             : { label } nút quay lại trang gốc của chế độ
//   panelTab               : { labels } tự chọn nút lọc trong khung (ví dụ "Comments")
//   dmButtons              : { profilePattern, textMustMatch, exclude, label } nút "Nhắn tin"
//                            cạnh tên người bình luận
//   dmOpen                 : { profilePath, labels, selectors, menuLabels } (ở messagesOnly):
//                            nút "Message"/"Send message" trên trang cá nhân; menuLabels là
//                            nút "…" cần bấm trước khi không có sẵn nút Message
//   findMessagesLink       : { paths, labels } tự tìm link "Tin nhắn" (Threads)
// ---------------------------------------------------------------------------
function cleanupMain(CFG) {
  if (window.__gcrClean) return window.__gcrClean.run(CFG);

  const H = 'data-gcr-hidden';
  const NS = 'data-gcr-ns';
  const P = 'data-gcr-panel';
  const norm = (p) => String(p || '').replace(/\/+$/, '') || '/';
  let navWidth = 0;
  let topHeight = 0;
  let bottomHeight = 0;
  let clickTries = 0;
  let lastClickAt = 0;
  let lastPath = '';
  let tabClicks = 0;
  let dmTries = 0;
  let dmLast = 0;
  let menuTries = 0;
  let menuLast = 0;

  const vis = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const pathOf = (a) => {
    try {
      const u = new URL(a.getAttribute('href'), location.href);
      return u.host === location.host ? norm(u.pathname) : '';
    } catch (e) {
      return '';
    }
  };
  const noInput = (el) => !el.querySelector('[contenteditable="true"],[role="textbox"],textarea');
  const shortTexts = (root, fn) => {
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = tw.nextNode())) {
      const t = (n.nodeValue || '').trim();
      if (t && t.length <= 60 && fn(t.toLowerCase(), n) === false) return;
    }
  };

  // Bỏ khoảng trống mà trang chừa cho phần đã ẩn
  function zeroAt(x, y, dist, props) {
    for (const el of document.elementsFromPoint(x, y)) {
      if (el === document.documentElement || el === document.body) continue;
      const cs = getComputedStyle(el);
      const tokens = new Set((el.getAttribute(NS) || '').split(' ').filter(Boolean));
      for (const [prop, tok, needPos] of props) {
        if (needPos && cs.position === 'static') continue;
        const v = parseFloat(cs[prop]) || 0;
        // khoảng trống bằng (hoặc gần bằng) phần đã ẩn
        if (v >= dist * 0.7 && v <= dist + 4) tokens.add(tok);
      }
      if (tokens.size) el.setAttribute(NS, [...tokens].join(' '));
    }
  }

  function fixShift() {
    if (navWidth) {
      zeroAt(navWidth + 4, Math.round(innerHeight / 2), navWidth, [
        ['marginLeft', 'm'],
        ['paddingLeft', 'p'],
        ['left', 'l', true],
      ]);
    }
    if (bottomHeight) {
      zeroAt(Math.round(innerWidth / 2), innerHeight - bottomHeight - 4, bottomHeight, [
        ['marginBottom', 'mb'],
        ['paddingBottom', 'pb'],
        ['bottom', 'b', true],
      ]);
    }
    if (topHeight) {
      zeroAt(Math.round(innerWidth / 2), topHeight + 4, topHeight, [
        ['marginTop', 'mt'],
        ['paddingTop', 'pt'],
        ['top', 't', true],
      ]);
    }
  }

  // Thanh trên cùng (ví dụ thanh "TikTok Studio")
  function hideTopBar() {
    const tb = CFG.topBar;
    if (!tb) return;
    const cands = [];
    const links = (tb.links || []).map(norm);
    for (const a of document.querySelectorAll('a[href]')) if (links.includes(pathOf(a))) cands.push(a);
    for (const s of tb.selectors || []) document.querySelectorAll(s).forEach((e) => cands.push(e));
    const texts = (tb.texts || []).map((t) => t.toLowerCase());
    if (texts.length && document.body) {
      shortTexts(document.body, (t, n) => {
        if (texts.includes(t) && n.parentElement) cands.push(n.parentElement);
      });
    }
    for (const c of cands) {
      if (!vis(c) || c.getBoundingClientRect().top > 80) continue;
      let el = c;
      while (el.parentElement && el.parentElement !== document.body) {
        const r = el.parentElement.getBoundingClientRect();
        if (r.height > 100 || r.top > 10) break;
        el = el.parentElement;
      }
      const r = el.getBoundingClientRect();
      if (r.top <= 10 && r.width >= innerWidth * 0.6 && r.height <= 100 && noInput(el)) {
        el.setAttribute(H, 'top');
        topHeight = Math.round(r.height);
        return;
      }
    }
  }

  // Thanh menu bên trái: tìm các link menu ở mép trái, lấy khung chung nhỏ nhất
  // của chúng rồi mở rộng ra cả cột hẹp chứa chúng.
  function hideNav() {
    const navPaths = (CFG.navLinks || []).map(norm);
    const cand = [];
    for (const a of document.querySelectorAll('a[href]')) {
      const p = pathOf(a);
      if (p && navPaths.includes(p)) cand.push({ el: a, key: p });
    }
    for (const s of CFG.navSelectors || []) {
      for (const el of document.querySelectorAll(s)) cand.push({ el, key: s });
    }
    hideBottomBar(cand);
    const leftMax = Math.max(320, innerWidth * 0.25);
    const ok = cand.filter((c) => {
      if (!vis(c.el)) return false;
      const r = c.el.getBoundingClientRect();
      return r.left < leftMax && r.top < innerHeight - 140;
    });
    if (new Set(ok.map((c) => c.key)).size < 2) return;

    let lca = ok[0].el;
    while (lca && !ok.every((c) => lca.contains(c.el))) lca = lca.parentElement;
    if (!lca || lca === document.body || lca === document.documentElement) return;

    const maxW = Math.min(420, innerWidth * 0.35);
    let col = lca;
    while (col.parentElement && col.parentElement !== document.body) {
      if (col.parentElement.getBoundingClientRect().width > maxW) break;
      col = col.parentElement;
    }
    const w = col.getBoundingClientRect().width;
    if (w <= 0 || w > maxW || !noInput(col)) return;
    col.setAttribute(H, 'nav');
    navWidth = Math.round(w);
  }

  // Khung hẹp: Instagram đưa thanh menu xuống dưới cùng → ẩn thanh đó
  function hideBottomBar(cand) {
    const ok = cand.filter((c) => vis(c.el) && c.el.getBoundingClientRect().top > innerHeight - 140);
    if (new Set(ok.map((c) => c.key)).size < 2) return;
    let lca = ok[0].el;
    while (lca && !ok.every((c) => lca.contains(c.el))) lca = lca.parentElement;
    if (!lca || lca === document.body || lca === document.documentElement) return;
    let bar = lca;
    while (bar.parentElement && bar.parentElement !== document.body) {
      const r = bar.parentElement.getBoundingClientRect();
      if (r.height > 140 || r.top < innerHeight - 160) break;
      bar = bar.parentElement;
    }
    const r = bar.getBoundingClientRect();
    if (r.width < innerWidth * 0.5 || r.height > 140 || !noInput(bar)) return;
    bar.setAttribute(H, 'bottom');
    bottomHeight = Math.round(r.height);
  }

  // Ẩn khối chứa một dòng chữ cố định (ví dụ "Your note")
  function hideByText() {
    const items = (CFG.hideTexts || []).map((x) => (typeof x === 'string' ? { text: x } : x));
    if (!items.length || !document.body) return;
    shortTexts(document.body, (t, n) => {
      const it = items.find((i) => i.text.toLowerCase() === t);
      if (!it) return;
      let el = n.parentElement;
      if (!el || el.closest('[' + H + ']') || !vis(el)) return;
      const maxH = it.maxHeight || 260;
      while (el.parentElement && el.parentElement !== document.body) {
        const p = el.parentElement;
        const r = p.getBoundingClientRect();
        if (r.height > maxH || r.width > (it.maxWidth || 700)) break;
        if (p.querySelector('input,textarea,[contenteditable="true"],[role="textbox"]')) break;
        el = p;
      }
      el.setAttribute(H, 'text');
    });
  }

  function hideSelectors() {
    for (const s of CFG.hideSelectors || []) {
      for (const el of document.querySelectorAll(s)) el.setAttribute(H, 'sel');
    }
  }

  // Tự bấm nút mở bảng (ví dụ biểu tượng trái tim "Thông báo" của Instagram)
  function clickOpener() {
    const c = CFG.clickOpen;
    if (!c) return;
    if (!(c.paths || ['/']).map(norm).includes(norm(location.pathname))) return;
    if (findPanel()) return;
    const now = Date.now();
    if (clickTries >= 4 || now - lastClickAt < 2500) return;
    const labels = (c.labels || []).map((s) => s.toLowerCase());
    for (const svg of document.querySelectorAll('svg[aria-label]')) {
      if (!labels.includes((svg.getAttribute('aria-label') || '').trim().toLowerCase())) continue;
      const target = svg.closest('a,[role="link"],[role="button"],button') || svg;
      clickTries += 1;
      lastClickAt = now;
      target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      return;
    }
  }

  // Tìm khung cần giữ lại (ví dụ bảng "Notifications")
  function findPanel() {
    const kp = CFG.panel;
    if (!kp || !document.body) return null;
    const old = document.querySelector('[' + P + ']');
    if (old && vis(old)) return old;
    if (old) old.removeAttribute(P);
    const titles = (kp.titles || []).map((t) => t.toLowerCase());
    let found = null;
    shortTexts(document.body, (t, n) => {
      if (!titles.includes(t)) return;
      const el = n.parentElement;
      if (!el || !vis(el) || el.closest('a[href],[role="link"],[' + H + ']')) return;
      if (el.getBoundingClientRect().left > (kp.maxLeft || 700)) return;
      let c = el;
      while (c.parentElement && c.parentElement !== document.body) {
        const r = c.parentElement.getBoundingClientRect();
        if (r.width > (kp.maxWidth || 560)) break;
        c = c.parentElement;
        if (r.height >= innerHeight * 0.6) {
          found = c;
          return false;
        }
      }
    });
    if (found) found.setAttribute(P, '');
    return found;
  }

  // Chỉ để lại khung: ẩn mọi thứ xung quanh, kéo khung về sát mép trái
  function isolate(panel) {
    let el = panel;
    while (el.parentElement) {
      const par = el.parentElement;
      for (const s of par.children) {
        if (s === el || s.id === 'gcr-back' || ['SCRIPT', 'STYLE', 'LINK', 'META'].includes(s.tagName)) continue;
        s.setAttribute(H, 'iso');
      }
      if (par === document.body) break;
      el = par;
    }
    for (let a = panel; a && a !== document.body; a = a.parentElement) {
      const cs = getComputedStyle(a);
      const tokens = new Set((a.getAttribute(NS) || '').split(' ').filter(Boolean));
      if (cs.position !== 'static' && (parseFloat(cs.left) || 0) > 4) tokens.add('l');
      if ((parseFloat(cs.marginLeft) || 0) > 4) tokens.add('m');
      if (cs.transform && cs.transform !== 'none') tokens.add('tf');
      if (tokens.size) a.setAttribute(NS, [...tokens].join(' '));
    }
  }

  // Ẩn các dòng thông báo không phải bình luận (thích, theo dõi...)
  function filterRows(panel) {
    const f = CFG.rowFilter;
    if (!f) return;
    const keep = new RegExp(f.keep, 'i');
    const drop = new RegExp(f.drop, 'i');
    const maxH = f.maxRowHeight || 150;
    const pw = panel.getBoundingClientRect().width;
    const tw = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
    const done = new Set();
    let n;
    while ((n = tw.nextNode())) {
      if (!drop.test(n.nodeValue || '')) continue;
      let row = n.parentElement;
      if (!row || row.closest('[' + H + ']')) continue;
      while (row.parentElement && row.parentElement !== panel) {
        const r = row.parentElement.getBoundingClientRect();
        if (r.height > maxH || r.width > pw + 2) break;
        row = row.parentElement;
      }
      if (done.has(row)) continue;
      done.add(row);
      const rr = row.getBoundingClientRect();
      if (rr.height < 20 || rr.height > maxH) continue;
      if (keep.test(row.textContent || '')) continue;
      row.setAttribute(H, 'row');
    }
  }

  // Nút "← Danh sách bình luận" khi đang ở trang khác trang gốc của chế độ
  function backButton() {
    const b = CFG.backButton;
    let btn = document.getElementById('gcr-back');
    let basePath = '';
    try {
      basePath = norm(new URL(CFG.baseUrl).pathname);
    } catch (e) {}
    if (!b || !basePath || norm(location.pathname) === basePath) {
      if (btn) btn.remove();
      return;
    }
    if (!btn && document.body) {
      btn = document.createElement('div');
      btn.id = 'gcr-back';
      btn.textContent = b.label;
      btn.addEventListener('click', () => {
        location.href = CFG.baseUrl;
      });
      document.body.appendChild(btn);
    }
  }

  // Tự chọn nút lọc trong khung (ví dụ "Comments" của Instagram) để chỉ hiện bình luận
  function clickTab(panel) {
    const t = CFG.panelTab;
    if (!t || panel.hasAttribute('data-gcr-tab') || tabClicks >= 3) return;
    const labels = (t.labels || []).map((x) => x.toLowerCase());
    let target = null;
    shortTexts(panel, (s, n) => {
      const el = n.parentElement;
      if (!labels.includes(s) || !el || !vis(el)) return;
      target = el.closest('[role="button"],[role="tab"],button,a,[tabindex]') || el;
      return false;
    });
    if (!target) return;
    panel.setAttribute('data-gcr-tab', '');
    tabClicks += 1;
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  }

  // Nút "Nhắn tin" cạnh tên người bình luận → báo app mở tin nhắn riêng với người đó
  function dmButtons() {
    const d = CFG.dmButtons;
    if (!d || !document.body) return;
    const re = new RegExp(d.profilePattern);
    const ex = (d.exclude || []).map((x) => x.toLowerCase());
    for (const a of document.querySelectorAll('a[href]')) {
      const next = a.nextElementSibling;
      if (next && next.classList && next.classList.contains('gcr-dm')) continue;
      if (a.closest('[' + H + '],header,#gcr-back') || a.querySelector('img,svg')) continue;
      let u;
      try {
        u = new URL(a.getAttribute('href'), location.href);
      } catch (e) {
        continue;
      }
      if (u.host !== location.host) continue;
      const m = u.pathname.match(re);
      if (!m) continue;
      const user = m[1];
      if (ex.includes(user.toLowerCase())) continue;
      const text = (a.textContent || '').trim();
      if (!text || (d.textMustMatch && text.toLowerCase() !== user.toLowerCase())) continue;
      if (!vis(a)) continue;
      const b = document.createElement('span');
      b.className = 'gcr-dm';
      b.textContent = d.label || 'Nhắn tin';
      b.title = 'Mở tin nhắn riêng với ' + user;
      const stop = (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        ev.stopImmediatePropagation();
      };
      b.addEventListener('pointerdown', stop, true);
      b.addEventListener('mousedown', stop, true);
      b.addEventListener('mouseup', stop, true);
      b.addEventListener(
        'click',
        (ev) => {
          stop(ev);
          location.href = location.origin + '/__gcr_dm__/' + encodeURIComponent(user);
        },
        true
      );
      a.insertAdjacentElement('afterend', b);
    }
    restLabels();
  }

  // [1.2.1] Đang nghỉ → nút hiện "Nghỉ còn m:ss" (bấm vẫn được, app sẽ hỏi lại)
  let restTicker = null;
  function restLabels() {
    const d = CFG.dmButtons;
    if (!d) return;
    const left = (CFG.restUntil || 0) - Date.now();
    for (const b of document.querySelectorAll('.gcr-dm')) {
      if (left > 0) {
        const s = Math.ceil(left / 1000);
        const t = 'Nghỉ còn ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
        if (b.textContent !== t) b.textContent = t;
        b.classList.add('gcr-rest');
      } else if (b.classList.contains('gcr-rest')) {
        b.textContent = d.label || 'Nhắn tin';
        b.classList.remove('gcr-rest');
      }
    }
    if (left > 0 && !restTicker) {
      restTicker = setInterval(restLabels, 1000);
    } else if (left <= 0 && restTicker) {
      clearInterval(restTicker);
      restTicker = null;
    }
  }

  // Đang mở trang cá nhân để nhắn tin → tự bấm nút "Message"/"Nhắn tin".
  // Không có nút đó (chưa theo dõi nhau) → bấm menu "…" rồi bấm "Send message".
  function clickDm() {
    const d = CFG.dmOpen;
    if (!d || !document.body) return;
    const now = Date.now();
    if (dmTries >= 6 || now - dmLast < 1200) return;
    let target = null;
    for (const s of d.selectors || []) {
      const el = document.querySelector(s);
      if (el && vis(el)) {
        target = el;
        break;
      }
    }
    if (!target) {
      const labels = (d.labels || []).map((x) => x.toLowerCase());
      shortTexts(document.body, (t, n) => {
        const el = n.parentElement;
        if (!labels.includes(t) || !el || !vis(el) || el.closest('[' + H + ']')) return;
        target = el.closest('[role="button"],button,a') || el;
        return false;
      });
    }
    if (!target) {
      openDmMenu(d, now);
      return;
    }
    dmTries += 1;
    dmLast = now;
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  }

  function openDmMenu(d, now) {
    const labels = (d.menuLabels || []).map((x) => x.toLowerCase());
    if (!labels.length || menuTries >= 3 || now - menuLast < 3000) return;
    for (const svg of document.querySelectorAll('svg[aria-label]')) {
      if (!labels.includes((svg.getAttribute('aria-label') || '').trim().toLowerCase())) continue;
      if (svg.closest('[' + H + ']') || !vis(svg)) continue;
      // chỉ lấy nút "…" ở phần đầu trang cá nhân
      if (svg.getBoundingClientRect().top > Math.max(400, innerHeight * 0.5)) continue;
      const btn = svg.closest('[role="button"],button,a') || svg;
      menuTries += 1;
      menuLast = now;
      btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      return;
    }
  }

  // Tìm link "Tin nhắn" của trang (dùng cho Threads, vì chưa biết chắc đường dẫn)
  function findMessagesPath() {
    const f = CFG.findMessagesLink;
    if (!f || norm(location.pathname) !== '/') return '';
    const paths = (f.paths || []).map(norm);
    const labels = (f.labels || []).map((s) => s.toLowerCase());
    for (const a of document.querySelectorAll('a[href]')) {
      const p = pathOf(a);
      if (!p || p === '/') continue;
      if (paths.some((x) => p === x || p.startsWith(x + '/'))) return p;
      const svg = a.querySelector('svg[aria-label]');
      const label = (a.getAttribute('aria-label') || (svg && svg.getAttribute('aria-label')) || a.textContent || '')
        .trim()
        .toLowerCase();
      if (labels.includes(label)) return p;
    }
    return '';
  }

  function run(newCfg) {
    if (newCfg) CFG = newCfg;
    if (location.pathname !== lastPath) {
      lastPath = location.pathname;
      clickTries = 0;
      lastClickAt = 0;
      tabClicks = 0;
    }
    // Khung đang ẩn / chưa có kích thước thật (tab chạy ngầm lúc mới mở) → chưa làm gì
    if (innerWidth < 320 || innerHeight < 300) return { messagesPath: '' };
    try {
      clickOpener();
      const panel = findPanel();
      if (panel) {
        isolate(panel);
        clickTab(panel);
        filterRows(panel);
      } else {
        hideTopBar();
        hideNav();
        fixShift();
      }
      hideByText();
      hideSelectors();
      backButton();
      dmButtons();
      clickDm();
    } catch (e) {}
    return { messagesPath: findMessagesPath() };
  }

  let timer = null;
  const later = () => {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      run();
    }, 400);
  };
  new MutationObserver(later).observe(document.documentElement, { childList: true, subtree: true });
  addEventListener('resize', later);
  window.__gcrClean = { run };
  return run();
}

// ---------------------------------------------------------------------------
// [Bản 1B] Nhận biết khách đang chat. Chạy trong thế giới riêng (trang không thấy),
// chỉ đọc TÊN ở phần đầu khung chat (mức cố gắng tốt nhất), không đọc tin nhắn.
// Cách làm: tìm ô nhập tin nhắn ở nửa dưới màn hình → khung chat là phần bên phải
// từ mép ô đó; tên khách là dòng chữ to/đậm nhất ở phần đầu khung chat.
// ---------------------------------------------------------------------------
function conversationProbe(P) {
  const boxes = [...document.querySelectorAll('[contenteditable="true"],[role="textbox"],textarea')].filter((e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.top > innerHeight * 0.45;
  });
  if (!boxes.length) return { hasChat: false };
  const left = Math.min(...boxes.map((e) => e.getBoundingClientRect().left)) - (P.paneOffset || 90);
  const maxTop = P.headerMaxTop || 130;
  const skip = new RegExp(
    P.skip ||
      '^(active|online|offline|typing|seen|đã xem|đang hoạt động|vừa truy cập|hoạt động|truy cập|đang soạn|·|instagram|tiktok|zalo|threads|messages|tin nhắn)',
    'i'
  );
  let best = '';
  let bestScore = 0;
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = tw.nextNode())) {
    const t = (n.nodeValue || '').replace(/\s+/g, ' ').trim();
    if (t.length < 2 || t.length > 60) continue;
    const el = n.parentElement;
    if (!el || el.closest('[data-gcr-hidden],#gcr-back,.gcr-dm,button,[role="button"],input,textarea')) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || r.top < -2 || r.top > maxTop || r.left < left) continue;
    if (skip.test(t) || /\d{1,2}:\d{2}/.test(t) || /^\d+\s*(m|h|d|w|phút|giờ|ngày)\b/i.test(t)) continue;
    const cs = getComputedStyle(el);
    const score = (parseFloat(cs.fontSize) || 12) * ((parseInt(cs.fontWeight, 10) || 400) / 400);
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  let user = '';
  if (P.profilePattern) {
    const re = new RegExp(P.profilePattern);
    for (const a of document.querySelectorAll('a[href]')) {
      const r = a.getBoundingClientRect();
      if (!r.width || r.top > maxTop || r.left < left || a.closest('[data-gcr-hidden]')) continue;
      try {
        const m = new URL(a.href).pathname.match(re);
        if (m) {
          user = m[1];
          break;
        }
      } catch (e) {}
    }
  }
  return { hasChat: true, name: best, user };
}

// [1B+] Đọc tin nhắn ĐANG HIỆN trong khung chat (chỉ để tìm Tên/SĐT/Địa chỉ, không lưu).
// Bong bóng nằm sát bên trái = tin của khách, sát bên phải = tin của shop.
function messageProbe(P) {
  const boxes = [...document.querySelectorAll('[contenteditable="true"],[role="textbox"],textarea')].filter((e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.top > innerHeight * 0.45;
  });
  if (!boxes.length) return [];
  const box = boxes.sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0];
  const br = box.getBoundingClientRect();
  const paneLeft = Math.max(0, br.left - (P.paneOffset || 30));
  const paneRight = innerWidth;
  const paneW = paneRight - paneLeft;
  const top = P.headerMaxTop || 110;
  const bottom = br.top - 4;
  const seen = new Set();
  const out = [];
  const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = tw.nextNode())) {
    if (!(n.nodeValue || '').trim()) continue;
    const el = n.parentElement;
    if (!el || el.closest('[data-gcr-hidden],#gcr-back,.gcr-dm,button,input,textarea,[contenteditable="true"]')) continue;
    const r = el.getBoundingClientRect();
    if (!r.width || r.top < top || r.bottom > bottom || r.left < paneLeft) continue;
    let b = el;
    while (b.parentElement && b.parentElement !== document.body) {
      if (b.parentElement.getBoundingClientRect().width >= paneW * 0.8) break;
      b = b.parentElement;
    }
    if (seen.has(b)) continue;
    seen.add(b);
    const bb = b.getBoundingClientRect();
    const leftGap = bb.left - paneLeft;
    const rightGap = paneRight - bb.right;
    const side = Math.abs(leftGap - rightGap) < 40 ? 'unknown' : leftGap < rightGap ? 'customer' : 'shop';
    const text = (b.innerText || '').trim();
    if (!text || text.length > 1500) continue;
    out.push({ side, text, top: bb.top });
  }
  out.sort((a, b) => a.top - b.top);
  return out.slice(-60).map((m) => ({ side: m.side, text: m.text }));
}

const MSG_WORLD = 1003;

async function readVisibleMessages(webContents, probe) {
  if (!webContents || webContents.isDestroyed()) return [];
  try {
    const r = await webContents.executeJavaScriptInIsolatedWorld(MSG_WORLD, [
      { code: '(' + messageProbe.toString() + ')(' + JSON.stringify(probe || {}) + ')' },
    ]);
    return Array.isArray(r) ? r : [];
  } catch (e) {
    return [];
  }
}

const PROBE_WORLD = 1002;

function normName(s) {
  return String(s || '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
}

// Trả về { key, name } hoặc null.
// key: "id:<mã hội thoại trong URL>" > "u:<tên đăng nhập>" > "n:<tên đã chuẩn hoá>"
async function detectConversation(webContents, opts) {
  if (!webContents || webContents.isDestroyed()) return null;
  let r = null;
  try {
    r = await webContents.executeJavaScriptInIsolatedWorld(PROBE_WORLD, [
      { code: '(' + conversationProbe.toString() + ')(' + JSON.stringify(opts.probe || {}) + ')' },
    ]);
  } catch (e) {
    r = null;
  }
  let idKey = null;
  try {
    idKey = opts.keyFromUrl ? opts.keyFromUrl(new URL(webContents.getURL())) : null;
  } catch (e) {}
  if (!idKey && (!r || !r.hasChat)) return null;
  if (opts.requireUrlKey && !idKey) return null; // nền tảng có mã hội thoại trên URL: chưa có mã = chưa mở chat
  const name = r && r.name ? String(r.name).slice(0, 80) : '';
  const user = r && r.user ? String(r.user).toLowerCase() : '';
  let key = null;
  if (idKey) key = 'id:' + idKey;
  else if (user) key = 'u:' + user;
  else if (name) key = 'n:' + normName(name);
  if (!key) return null;
  return { key, name: name || user };
}

function buildCleanupScript(cfg) {
  return '(' + cleanupMain.toString() + ')(' + JSON.stringify(cfg || {}) + ')';
}

module.exports = {
  id: 'generic',
  name: 'Khác',
  messagesUrl: '',
  commentsUrl: '',
  // Tên miền được mở ngay trong tab. Với "Khác" thì lấy theo URL người dùng nhập.
  domains: [],
  color: '#6b7280',

  // Cấu hình "chỉ tin nhắn" / "chỉ bình luận". null = giữ nguyên trang.
  messagesOnly: null,
  commentsOnly: null,

  parseUnread(title) {
    return parseTitleCount(title);
  },

  // [Bản 1B] Trả về { key, name } hoặc null. generic luôn trả null.
  async getCurrentConversation(_webContents) {
    return null;
  },

  // Mở thẳng một hội thoại theo key (nếu nền tảng có đường dẫn riêng). null = không có.
  conversationUrl(_key) {
    return null;
  },

  // [Chừa cho sau] Đọc tin nhắn đang hiện trên màn hình. Hiện để trống.
  async getVisibleMessages(_webContents) {
    return [];
  },

  parseTitleCount,
  buildCleanupScript,
  detectConversation,
  readVisibleMessages,
  normName,
};
