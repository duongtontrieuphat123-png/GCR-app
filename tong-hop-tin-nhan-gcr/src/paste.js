// src/paste.js
// [Bản 2] Dán chữ / ảnh vào ô nhập của trang đang mở. KHÔNG BAO GIỜ bấm Enter hay nút Gửi.
// Cách làm: chép vào clipboard → đặt con trỏ vào ô nhập → giả lập Ctrl+V (webContents.paste)
// → kiểm tra ô nhập có thay đổi không. Không chắc đã dán → báo "Đã chép, hãy bấm Ctrl+V".

const electron = require('electron');
const { clipboard, nativeImage } = electron;

// Electron mới: clipboard.write([ClipboardItem]) (bất đồng bộ). Bản cũ: writeImage/writeText.
async function copyText(text) {
  await Promise.resolve(clipboard.writeText(text));
}

async function copyImage(img) {
  if (typeof clipboard.writeImage === 'function') {
    clipboard.writeImage(img);
    return;
  }
  const CI = electron.ClipboardItem || globalThis.ClipboardItem;
  const png = img.toPNG();
  await clipboard.write([new CI({ 'image/png': new Blob([new Uint8Array(png)], { type: 'image/png' }) })]);
}

const WORLD = 1004; // thế giới riêng, trang web không thấy

// Tìm ô nhập: ưu tiên ô đang được chọn trong trang (ví dụ ô trả lời bình luận vừa bấm),
// không có thì lấy ô nhập thấp nhất màn hình (ô chat). Đặt con trỏ ở cuối.
function focusComposer() {
  const visible = (e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && !e.closest('[data-gcr-hidden]');
  };
  const editable = (e) =>
    !!e &&
    (e.isContentEditable ||
      e.tagName === 'TEXTAREA' ||
      (e.tagName === 'INPUT' && /^(text|search|)$/i.test(e.getAttribute('type') || '')) ||
      (e.getAttribute && e.getAttribute('role') === 'textbox'));
  let el = document.activeElement;
  if (!(editable(el) && visible(el))) {
    const list = [...document.querySelectorAll('[contenteditable="true"],textarea,[role="textbox"]')].filter(visible);
    list.sort((a, b) => b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom);
    el = list[0] || null;
  }
  if (!el) return { found: false };
  if (!el.isContentEditable && el.tagName !== 'TEXTAREA' && el.tagName !== 'INPUT') {
    const inner = el.querySelector('[contenteditable="true"],textarea');
    if (inner) el = inner;
  }
  el.focus();
  if (el.isContentEditable) {
    const sel = getSelection();
    if (!sel.rangeCount || !el.contains(sel.anchorNode)) {
      const r = document.createRange();
      r.selectNodeContents(el);
      r.collapse(false);
      sel.removeAllRanges();
      sel.addRange(r);
    }
  }
  window.__gcrComposer = el;
  return { found: true };
}

// "Dấu vân tay" để biết đã dán được chưa: độ dài chữ trong ô nhập + số ảnh xem trước
function signature() {
  const el = window.__gcrComposer;
  const text = el ? String(el.value != null ? el.value : el.innerText || '').length : -1;
  const media = document.querySelectorAll('img[src^="blob:"],img[src^="data:"],video[src^="blob:"]').length;
  return { text, media };
}

const FOCUS_CODE = '(' + focusComposer.toString() + ')()';
const SIG_CODE = '(' + signature.toString() + ')()';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function run(wc, code) {
  return wc.executeJavaScriptInIsolatedWorld(WORLD, [{ code }]);
}

// items: [{ type: 'text', text }] hoặc [{ type: 'image', path }]
// Trả về { ok: số món dán chắc chắn được, copied: true, total }
async function pasteItems(wc, items) {
  if (!wc || wc.isDestroyed()) return { ok: 0, total: items.length, copied: false, noBox: true };
  let ok = 0;
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    try {
      if (it.type === 'text') await copyText(it.text);
      else {
        const img = nativeImage.createFromPath(it.path);
        if (img.isEmpty()) continue;
        await copyImage(img);
      }
    } catch (_) {
      return { ok, total: items.length, copied: false, noBox: false, copyFailed: true };
    }
    wc.focus();
    let f = null;
    try {
      f = await run(wc, FOCUS_CODE);
    } catch (_) {}
    if (!f || !f.found) return { ok, total: items.length, copied: true, noBox: true };
    let before = null;
    try {
      before = await run(wc, SIG_CODE);
    } catch (_) {}
    wc.paste();
    await wait(it.type === 'image' ? 900 : 350);
    let after = null;
    try {
      after = await run(wc, SIG_CODE);
    } catch (_) {}
    if (before && after && (after.text !== before.text || after.media !== before.media)) ok += 1;
    if (i < items.length - 1) await wait(400);
  }
  return { ok, total: items.length, copied: true, noBox: false };
}

module.exports = { pasteItems };
