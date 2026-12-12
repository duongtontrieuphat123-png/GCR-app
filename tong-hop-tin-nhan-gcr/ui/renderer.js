// ui/renderer.js – giao diện thanh bên, công tắc, hộp thoại
'use strict';

const $ = (id) => document.getElementById(id);
let state = null;
let dragId = null;
let lastBadgeTotal = -1;

// ---------------- vẽ ----------------
function fmt(n) {
  return n > 99 ? '99+' : n > 0 ? String(n) : '';
}

function render() {
  if (!state) return;
  document.documentElement.style.setProperty('--sidebar', state.sidebarWidth + 'px');

  for (const b of document.querySelectorAll('.mode-switch button')) {
    b.classList.toggle('on', b.dataset.mode === state.mode);
  }
  $('cntMessages').textContent = fmt(state.totals.messages);
  $('cntComments').textContent = fmt(state.totals.comments);

  const ul = $('accounts');
  ul.textContent = '';
  const other = state.mode === 'messages' ? 'comments' : 'messages';

  for (const a of state.accounts) {
    const disabled = state.mode === 'comments' && !a.commentsUrl;
    const li = document.createElement('li');
    li.className = 'acc' + (a.id === state.activeId && !disabled ? ' active' : '') + (disabled ? ' disabled' : '');
    li.dataset.id = a.id;
    li.draggable = true;
    li.title = a.name;

    const ico = document.createElement('div');
    ico.className = 'ico';
    ico.style.background = a.color;
    if (a.favicon) {
      const img = document.createElement('img');
      img.src = a.favicon;
      img.alt = '';
      img.onerror = () => {
        img.remove();
        ico.classList.remove('has-img');
        ico.style.background = a.color;
        ico.textContent = (a.name.trim()[0] || '?').toUpperCase();
      };
      ico.classList.add('has-img');
      ico.style.background = '';
      ico.appendChild(img);
    } else {
      ico.textContent = (a.name.trim()[0] || '?').toUpperCase();
    }
    const dot = document.createElement('span');
    dot.className = 'dot' + (a.unread[other] > 0 ? ' on' : '');
    dot.title = other === 'comments' ? 'Có bình luận/thông báo mới' : 'Có tin nhắn mới';
    ico.appendChild(dot);

    const meta = document.createElement('div');
    meta.className = 'meta';
    const name = document.createElement('div');
    name.className = 'name';
    name.textContent = a.name;
    const sub = document.createElement('div');
    sub.className = 'sub';
    const pf = state.platforms.find((p) => p.id === a.platform);
    sub.textContent = disabled ? 'Không có bình luận' : pf ? pf.name : '';
    meta.append(name, sub);

    const cnt = document.createElement('span');
    cnt.className = 'cnt';
    cnt.textContent = disabled ? '' : fmt(a.unread[state.mode]);

    li.append(ico, meta, cnt);
    ul.appendChild(li);
  }

  const active = state.accounts.find((a) => a.id === state.activeId);
  const ph = $('placeholder');
  if (!state.accounts.length) ph.textContent = 'Chưa có tài khoản nào. Bấm "+ Thêm tài khoản" để bắt đầu.';
  else if (state.mode === 'comments' && !state.accounts.some((a) => a.commentsUrl))
    ph.textContent = 'Chưa có tài khoản nào có bình luận.';
  else if (!active) ph.textContent = 'Chọn một tài khoản ở bên trái.';
  else ph.textContent = 'Đang tải…';

  updateBadge(state.totals.messages + state.totals.comments);
}

// Vẽ số chưa đọc lên biểu tượng taskbar
function updateBadge(total) {
  if (total === lastBadgeTotal) return;
  lastBadgeTotal = total;
  if (total <= 0) {
    window.gcr.setBadge(null, 0);
    return;
  }
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = '#ef4444';
  g.beginPath();
  g.arc(16, 16, 15, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#fff';
  const text = total > 99 ? '99+' : String(total);
  g.font = `bold ${text.length >= 3 ? 13 : text.length === 2 ? 17 : 20}px "Segoe UI", Arial, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, 16, 17);
  window.gcr.setBadge(c.toDataURL('image/png'), total);
}

// ---------------- sự kiện thanh bên ----------------
for (const b of document.querySelectorAll('.mode-switch button')) {
  b.addEventListener('click', () => window.gcr.setMode(b.dataset.mode));
}

const ul = $('accounts');

ul.addEventListener('click', (e) => {
  const li = e.target.closest('.acc');
  if (!li || li.classList.contains('disabled')) return;
  window.gcr.select(li.dataset.id);
});

ul.addEventListener('contextmenu', (e) => {
  const li = e.target.closest('.acc');
  if (!li) return;
  e.preventDefault();
  window.gcr.showAccountMenu(li.dataset.id);
});

// Kéo thả đổi thứ tự
function clearDropMarks() {
  for (const el of ul.querySelectorAll('.drop-before, .drop-after')) el.classList.remove('drop-before', 'drop-after');
}

ul.addEventListener('dragstart', (e) => {
  const li = e.target.closest('.acc');
  if (!li) return;
  dragId = li.dataset.id;
  li.classList.add('dragging');
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', dragId);
});

ul.addEventListener('dragover', (e) => {
  if (!dragId) return;
  e.preventDefault();
  const li = e.target.closest('.acc');
  clearDropMarks();
  if (!li || li.dataset.id === dragId) return;
  const r = li.getBoundingClientRect();
  li.classList.add(e.clientY < r.top + r.height / 2 ? 'drop-before' : 'drop-after');
});

ul.addEventListener('drop', (e) => {
  e.preventDefault();
  const li = e.target.closest('.acc');
  const from = dragId;
  clearDropMarks();
  dragId = null;
  if (!li || !from || li.dataset.id === from || !state) return;
  const r = li.getBoundingClientRect();
  const after = e.clientY >= r.top + r.height / 2;
  const ids = state.accounts.map((a) => a.id).filter((id) => id !== from);
  let idx = ids.indexOf(li.dataset.id);
  if (after) idx += 1;
  ids.splice(idx, 0, from);
  // cập nhật ngay cho mượt, main sẽ gửi lại trạng thái chuẩn
  state.accounts.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  render();
  window.gcr.reorder(ids);
});

ul.addEventListener('dragend', () => {
  dragId = null;
  clearDropMarks();
  for (const el of ul.querySelectorAll('.dragging')) el.classList.remove('dragging');
  render();
});

// ---------------- hộp thoại ----------------
const modal = $('modal');

function openDialog(form) {
  for (const f of modal.querySelectorAll('.dialog')) f.hidden = f !== form;
  modal.hidden = false;
  window.gcr.setOverlay(true); // ẩn trang web để hộp thoại không bị che
}

function closeDialog() {
  modal.hidden = true;
  for (const f of modal.querySelectorAll('.dialog')) f.hidden = true;
  window.gcr.setOverlay(false);
}

for (const b of modal.querySelectorAll('[data-close]')) b.addEventListener('click', closeDialog);
modal.addEventListener('mousedown', (e) => {
  if (e.target === modal) closeDialog();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !modal.hidden) closeDialog();
});

// --- Thêm tài khoản ---
let addPlatform = 'instagram';

function pickPlatform(id) {
  addPlatform = id;
  const p = state.platforms.find((x) => x.id === id);
  for (const b of $('platformButtons').children) b.classList.toggle('on', b.dataset.id === id);
  $('addMsgUrl').value = p ? p.messagesUrl : '';
  $('addCmtUrl').value = p ? p.commentsUrl : '';
  $('addMsgUrl').placeholder = id === 'generic' ? 'https://... (bắt buộc)' : 'https://...';
  if (!$('addName').dataset.touched) $('addName').value = id === 'generic' ? '' : p.name;
  $('addError').textContent = '';
}

$('btnAdd').addEventListener('click', () => {
  if (!state) return;
  const wrap = $('platformButtons');
  wrap.textContent = '';
  for (const p of state.platforms) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.id = p.id;
    b.textContent = p.name;
    b.addEventListener('click', () => pickPlatform(p.id));
    wrap.appendChild(b);
  }
  delete $('addName').dataset.touched;
  $('addName').value = '';
  pickPlatform('instagram');
  openDialog($('addForm'));
  setTimeout(() => $('addName').select(), 0);
});

$('addName').addEventListener('input', () => ($('addName').dataset.touched = '1'));

$('addForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = $('addName').value.trim();
  const messagesUrl = $('addMsgUrl').value.trim();
  const commentsUrl = $('addCmtUrl').value.trim();
  if (!name) return ($('addError').textContent = 'Cần nhập tên tài khoản.');
  if (!messagesUrl) return ($('addError').textContent = 'Cần nhập URL tin nhắn.');
  if (!/^https:\/\//i.test(messagesUrl) || (commentsUrl && !/^https:\/\//i.test(commentsUrl)))
    return ($('addError').textContent = 'URL phải bắt đầu bằng https://');
  const r = await window.gcr.addAccount({ platform: addPlatform, name, messagesUrl, commentsUrl });
  if (r && r.ok) closeDialog();
  else $('addError').textContent = (r && r.error) || 'Không thêm được tài khoản.';
});

// --- Đổi tên ---
let renameId = null;

window.gcr.onRenameRequest((id) => {
  const a = state && state.accounts.find((x) => x.id === id);
  if (!a) return;
  renameId = id;
  $('renameInput').value = a.name;
  $('renameError').textContent = '';
  openDialog($('renameForm'));
  setTimeout(() => $('renameInput').select(), 0);
});

$('renameForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = $('renameInput').value.trim();
  if (!name) return ($('renameError').textContent = 'Cần nhập tên.');
  const r = await window.gcr.renameAccount(renameId, name);
  if (r && r.ok) closeDialog();
  else $('renameError').textContent = (r && r.error) || 'Không đổi được tên.';
});

// ---------------- [1B] khung khách hàng ----------------
let cust = null;

function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function renderCustomer() {
  const panel = $('cust');
  if (!cust || cust.mode !== 'messages') {
    panel.hidden = true;
    document.documentElement.style.setProperty('--panel-space', '0px');
    return;
  }
  panel.hidden = false;
  const w = cust.collapsed ? cust.panelClosed : cust.panelOpen;
  document.documentElement.style.setProperty('--panel', w + 'px');
  document.documentElement.style.setProperty('--panel-space', w + 'px');
  panel.classList.toggle('collapsed', cust.collapsed);
  $('custToggle').textContent = cust.collapsed ? '«' : '»';

  const body = $('custBody');
  body.textContent = '';
  if (!cust.account) {
    body.appendChild(el('div', 'muted', 'Chọn một tài khoản ở bên trái.'));
    return;
  }

  const conv = cust.conversation;
  const c = cust.customer;
  const auto = (c && c.auto) || {};
  const sug = (c && c.suggest) || {};

  // Nhắc chọn nhãn khi khách vừa gửi SĐT
  if (c && c.promptLabel) {
    const box = el('div', 'prompt');
    box.appendChild(el('div', 'prompt-title', '📌 Khách vừa gửi SĐT – nhớ chọn nhãn cho khách'));
    if (c.label) {
      const warn = /bom hàng/i.test(c.labelName);
      const w2 = el('div', warn ? 'prompt-warn' : 'prompt-note');
      w2.textContent = (warn ? '⚠️ ' : '') + `Khách đang có nhãn "${c.labelName}". Bấm lại đúng nhãn đó nếu muốn giữ.`;
      box.appendChild(w2);
    }
    const later = el('button', 'link', 'Để sau');
    later.addEventListener('click', () => window.gcr.dismissLabelPrompt());
    box.appendChild(later);
    body.appendChild(box);
  }

  const card = el('div', 'card');
  const row = (k, v, isAuto) => {
    const r = el('div', 'row');
    const vv = el('span', 'v');
    if (v) vv.textContent = v;
    else {
      vv.textContent = '—';
      vv.classList.add('empty');
    }
    if (isAuto && v) vv.appendChild(el('span', 'dot-auto', '🟡'));
    r.append(el('span', 'k', k), vv);
    card.appendChild(r);
    return r;
  };
  row('Tài khoản', cust.account.name);

  if (!conv) {
    body.appendChild(card);
    const b = el('button', 'unknown', 'Chưa nhận ra khách – bấm để nhập tên');
    b.addEventListener('click', () => openCustomerForm(true));
    body.appendChild(b);
    const tip = el('div', 'muted', 'Mở một cuộc trò chuyện để app tự đọc tên khách.');
    tip.style.marginTop = '10px';
    body.appendChild(tip);
    return;
  }

  const nameRow = row('Tên', (c && c.name) || conv.name || '(không đọc được tên)', auto.name);
  const edit = el('button', 'link', 'Sửa');
  edit.addEventListener('click', () => openCustomerForm(false));
  nameRow.appendChild(edit);
  row('SĐT', c && c.phone, auto.phone);
  row('Địa chỉ', c && c.address, auto.address);

  if (auto.name || auto.phone || auto.address) {
    const a = el('div', 'autobox');
    a.appendChild(el('span', '', '🟡 App tự điền từ tin nhắn – kiểm tra lại'));
    const btns = el('div', 'autobtns');
    const yes = el('button', 'btn small primary', '✓ Đúng rồi');
    yes.addEventListener('click', () => window.gcr.confirmCustomer());
    const fix = el('button', 'btn small', 'Sửa');
    fix.addEventListener('click', () => openCustomerForm(false));
    btns.append(yes, fix);
    a.appendChild(btns);
    card.appendChild(a);
  }

  const names = { name: 'Tên', phone: 'SĐT', address: 'Địa chỉ' };
  for (const f of ['name', 'phone', 'address']) {
    if (!sug[f]) continue;
    const sb = el('div', 'suggest');
    sb.appendChild(el('span', '', `💡 ${names[f]} mới trong tin nhắn: `));
    sb.appendChild(el('b', '', sug[f]));
    const use = el('button', 'link', 'Dùng');
    use.addEventListener('click', () => window.gcr.useSuggestion(f));
    sb.appendChild(use);
    card.appendChild(sb);
  }

  const r4 = el('div', 'row');
  const v4 = el('span', 'v');
  if (c && c.label) {
    const chip = el('span', 'chip', c.labelName);
    chip.style.background = c.labelColor;
    v4.appendChild(chip);
  } else {
    v4.appendChild(el('span', 'muted', 'Chưa có nhãn'));
  }
  r4.append(el('span', 'k', 'Nhãn'), v4);
  card.appendChild(r4);
  if (c && c.labelSetAt) row('Ngày gắn', fmtDate(c.labelSetAt));
  if (c && c.autoChange) {
    const n = c.autoChange.daysLeft;
    card.appendChild(
      el('div', 'countdown', n > 0 ? `Còn ${n} ngày nữa chuyển sang ${c.autoChange.to}` : `Sắp chuyển sang ${c.autoChange.to}`)
    );
  }
  body.appendChild(card);

  body.appendChild(el('div', 'sec-title', 'Gắn nhãn'));
  const list = el('div', 'labels' + (c && c.promptLabel ? ' attention' : ''));
  for (const l of cust.labels) {
    const b = el('button', 'lbtn' + (c && c.label === l.id ? ' on' : ''));
    const sw = el('span', 'sw');
    sw.style.background = l.color;
    b.append(sw, document.createTextNode(l.name));
    if (c && c.label === l.id) b.style.borderColor = l.color;
    b.addEventListener('click', async () => {
      const r = await window.gcr.setCustomerLabel(l.id);
      if (r && !r.ok && r.error) alert(r.error);
    });
    list.appendChild(b);
  }
  body.appendChild(list);
  if (c && c.label) {
    const clear = el('button', 'btn', 'Bỏ nhãn');
    clear.style.marginTop = '10px';
    clear.style.width = '100%';
    clear.addEventListener('click', () => window.gcr.setCustomerLabel(null));
    body.appendChild(clear);
  }
}

function openCustomerForm(isNew) {
  const c = cust && cust.customer;
  const conv = cust && cust.conversation;
  $('custFormTitle').textContent = isNew ? 'Nhập thông tin khách' : 'Sửa thông tin khách';
  $('custName').value = isNew ? '' : (c && c.name) || (conv && conv.name) || '';
  $('custPhone').value = (c && c.phone) || '';
  $('custAddress').value = (c && c.address) || '';
  $('custError').textContent = '';
  openDialog($('custForm'));
  setTimeout(() => $('custName').select(), 0);
}

$('custForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = $('custName').value.trim();
  if (!name) return ($('custError').textContent = 'Cần nhập tên khách.');
  const r = await window.gcr.editCustomer(name, $('custPhone').value.trim(), $('custAddress').value.trim());
  if (r && r.ok) closeDialog();
  else $('custError').textContent = (r && r.error) || 'Không lưu được.';
});

$('custToggle').addEventListener('click', () => {
  if (cust) window.gcr.setPanelCollapsed(!cust.collapsed);
});

$('btnCustomers').addEventListener('click', () => window.gcr.openCustomers());

window.gcr.onCustomer((p) => {
  cust = p;
  renderCustomer();
});
window.gcr.getCustomer().then((p) => {
  if (p) {
    cust = p;
    renderCustomer();
  }
});

// ---------------- [Bản 2] thanh tin nhắn mẫu / ảnh mẫu ----------------
let tb = null;
let editTexts = false;
let editImgs = false;
let toastTimer = null;

function toast(msg, warn) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.toggle('warn', warn === true || warn === 'warn');
  t.classList.toggle('ok', warn === 'ok');
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), warn ? 6000 : 2500);
}

// [1.2.1] thông báo từ app (hết giờ nghỉ…)
window.gcr.onToast((t) => {
  if (t.msg) toast(String(t.msg), t.kind === 'ok' ? 'ok' : t.kind === 'warn' ? 'warn' : false);
});

// ---------------- [1.2.1] Cài đặt an toàn ----------------
const SAFETY_NUM = { sFastCount: 'fastCount', sFastMinutes: 'fastMinutes', sFastRest: 'fastRest', sDayCount: 'dayCount', sDayRest: 'dayRest' };
const SAFETY_ON = { sFastOn: 'fastOn', sDayOn: 'dayOn', sVaryOn: 'varyOn', sExtractOn: 'extractOn' };

function syncSafetyInputs() {
  $('sFastCount').disabled = $('sFastMinutes').disabled = $('sFastRest').disabled = !$('sFastOn').checked;
  $('sDayCount').disabled = $('sDayRest').disabled = !$('sDayOn').checked;
}

$('btnSafety').addEventListener('click', async () => {
  const s = await window.gcr.getSafety();
  if (!s) return;
  for (const [el, k] of Object.entries(SAFETY_NUM)) $(el).value = s[k];
  for (const [el, k] of Object.entries(SAFETY_ON)) $(el).checked = !!s[k];
  syncSafetyInputs();
  $('safetyError').textContent = '';
  openDialog($('safetyForm'));
});
for (const id of ['sFastOn', 'sDayOn']) $(id).addEventListener('change', syncSafetyInputs);

$('safetyForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const v = {};
  for (const [el, k] of Object.entries(SAFETY_ON)) v[k] = $(el).checked;
  for (const [el, k] of Object.entries(SAFETY_NUM)) {
    const raw = $(el).value.trim();
    const n = Number(raw);
    if (!raw || !Number.isInteger(n) || n < Number($(el).min) || n > Number($(el).max)) {
      $('safetyError').textContent = `Ô số phải là số nguyên từ ${$(el).min} đến ${$(el).max}.`;
      $(el).focus();
      return;
    }
    v[k] = n;
  }
  const r = await window.gcr.setSafety(v);
  if (!r || !r.ok) {
    $('safetyError').textContent = (r && r.error) || 'Không lưu được.';
    return;
  }
  closeDialog();
  toast('Đã lưu cài đặt an toàn');
});

function showResult(r, okMsg) {
  if (!r) return;
  if (r.cancelled) return;
  if (!r.ok) return toast(r.error || 'Không làm được.', true);
  if (r.warn) return toast(r.warn, true);
  if (r.info) return toast(r.info, true);
  if (okMsg) toast(okMsg);
}

function toolbarHeight() {
  if (!tb || !state || !state.activeId) return 0;
  const h = tb.collapsed ? tb.heights.closed : tb.heights.open;
  return h[state.mode] || 0;
}

// Kéo thả để đổi thứ tự (dùng chung cho nút mẫu và ảnh mẫu)
function makeSortable(list, onDrop) {
  let dragId = null;
  list.ondragstart = (e) => {
    const it = e.target.closest('[data-id]');
    if (!it) return;
    dragId = it.dataset.id;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/x-gcr', dragId);
  };
  const clear = () => list.querySelectorAll('.drop-before,.drop-after').forEach((x) => x.classList.remove('drop-before', 'drop-after'));
  list.ondragover = (e) => {
    if (!dragId) return;
    e.preventDefault();
    e.stopPropagation();
    clear();
    const it = e.target.closest('[data-id]');
    if (!it || it.dataset.id === dragId) return;
    const r = it.getBoundingClientRect();
    it.classList.add(e.clientX < r.left + r.width / 2 ? 'drop-before' : 'drop-after');
  };
  list.ondrop = (e) => {
    if (!dragId) return;
    e.preventDefault();
    e.stopPropagation();
    const it = e.target.closest('[data-id]');
    const from = dragId;
    dragId = null;
    clear();
    if (!it || it.dataset.id === from) return;
    const ids = [...list.querySelectorAll('[data-id]')].map((x) => x.dataset.id).filter((id) => id !== from);
    const r = it.getBoundingClientRect();
    let idx = ids.indexOf(it.dataset.id);
    if (e.clientX >= r.left + r.width / 2) idx += 1;
    ids.splice(idx, 0, from);
    onDrop(ids);
  };
  list.ondragend = () => {
    dragId = null;
    clear();
  };
}

function renderToolbar() {
  const bar = $('toolbar');
  const h = toolbarHeight();
  document.documentElement.style.setProperty('--tb-h', h + 'px');
  if (!tb || !h) {
    bar.hidden = true;
    return;
  }
  bar.hidden = false;
  bar.classList.toggle('tb-collapsed', tb.collapsed);
  $('tbToggle').textContent = tb.collapsed ? '▴ Mở tin nhắn mẫu & ảnh mẫu' : '▾';
  $('tbImgRow').hidden = state.mode !== 'messages'; // ảnh chỉ dùng ở chế độ Tin nhắn

  // tin nhắn mẫu
  const tl = $('tbTexts');
  tl.textContent = '';
  tl.classList.toggle('editing', editTexts);
  $('tbEditTexts').textContent = editTexts ? '✓ Xong' : '✎ Chỉnh sửa';
  $('tbEditTexts').classList.toggle('on', editTexts);
  $('tbAddText').hidden = !editTexts;
  if (!tb.texts.length) tl.appendChild(el('span', 'tb-empty', 'Chưa có mẫu – bấm ✎ Chỉnh sửa → + Thêm mẫu'));
  for (const t of tb.texts) {
    const b = el('button', 'tb-btn');
    b.dataset.id = t.id;
    b.title = t.content;
    b.appendChild(document.createTextNode(t.name));
    if (editTexts) {
      b.draggable = true;
      const ed = el('span', 'ico-btn', '✎');
      ed.title = 'Sửa';
      ed.addEventListener('click', (e) => {
        e.stopPropagation();
        openTplForm(t);
      });
      const del = el('span', 'ico-btn del', '✕');
      del.title = 'Xoá';
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        deleteTpl(t);
      });
      b.append(ed, del);
      b.addEventListener('click', () => openTplForm(t));
    } else {
      b.addEventListener('click', async () => showResult(await window.gcr.pasteText(t.id), `✓ Đã dán "${t.name}" vào ô chat`));
    }
    tl.appendChild(b);
  }
  makeSortable(tl, (ids) => window.gcr.reorderTextTemplates(ids));

  // ảnh mẫu
  const il = $('tbImages');
  il.textContent = '';
  il.classList.toggle('editing', editImgs);
  $('tbEditImgs').textContent = editImgs ? '✓ Xong' : '✎ Chỉnh sửa';
  $('tbEditImgs').classList.toggle('on', editImgs);
  if (!tb.images.length) il.appendChild(el('span', 'tb-empty', 'Chưa có ảnh mẫu – bấm + Thêm ảnh mẫu'));
  for (const img of tb.images) {
    const d = el('div', 'thumb');
    d.dataset.id = img.id;
    d.title = img.name;
    if (img.thumb) d.style.backgroundImage = `url("${img.thumb}")`;
    d.appendChild(el('span', 'nm', img.name));
    if (editImgs) {
      d.draggable = true;
      const ren = el('button', 'ico-btn ren', '✎');
      ren.title = 'Đổi tên';
      ren.addEventListener('click', (e) => {
        e.stopPropagation();
        openImgForm(img);
      });
      const del = el('button', 'ico-btn del', '✕');
      del.title = 'Xoá';
      del.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (confirm(`Xoá ảnh mẫu "${img.name}"?`)) showResult(await window.gcr.removeImageTemplate(img.id));
      });
      d.append(ren, del);
    } else {
      d.addEventListener('click', async () => showResult(await window.gcr.pasteImage(img.id), '✓ Đã dán ảnh vào ô chat'));
    }
    il.appendChild(d);
  }
  makeSortable(il, (ids) => window.gcr.reorderImageTemplates(ids));
}

let tplEditing = null;
function openTplForm(t) {
  tplEditing = t || null;
  $('tplTitle').textContent = t ? 'Sửa tin nhắn mẫu' : 'Thêm tin nhắn mẫu';
  $('tplName').value = t ? t.name : '';
  $('tplContent').value = t ? t.content : '';
  $('tplDelete').hidden = !t;
  $('tplError').textContent = '';
  openDialog($('tplForm'));
  setTimeout(() => $(t ? 'tplContent' : 'tplName').focus(), 0);
}

async function deleteTpl(t) {
  if (!confirm(`Xoá tin nhắn mẫu "${t.name}"?`)) return false;
  showResult(await window.gcr.removeTextTemplate(t.id));
  return true;
}

$('tplForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = $('tplName').value.trim();
  const content = $('tplContent').value;
  const r = tplEditing
    ? await window.gcr.updateTextTemplate(tplEditing.id, name, content)
    : await window.gcr.addTextTemplate(name, content);
  if (r && r.ok) closeDialog();
  else $('tplError').textContent = (r && r.error) || 'Không lưu được.';
});
$('tplDelete').addEventListener('click', async () => {
  if (tplEditing && (await deleteTpl(tplEditing))) closeDialog();
});

let imgEditing = null;
function openImgForm(img) {
  imgEditing = img;
  $('imgName').value = img.name;
  $('imgError').textContent = '';
  openDialog($('imgForm'));
  setTimeout(() => $('imgName').select(), 0);
}
$('imgForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const r = await window.gcr.renameImageTemplate(imgEditing.id, $('imgName').value);
  if (r && r.ok) closeDialog();
  else $('imgError').textContent = (r && r.error) || 'Không lưu được.';
});

$('tbEditTexts').addEventListener('click', () => {
  editTexts = !editTexts;
  renderToolbar();
});
$('tbEditImgs').addEventListener('click', () => {
  editImgs = !editImgs;
  renderToolbar();
});
$('tbAddText').addEventListener('click', () => openTplForm(null));
$('tbAddImg').addEventListener('click', async () => showResult(await window.gcr.addImageTemplates(), '✓ Đã thêm ảnh mẫu'));
$('tbPick').addEventListener('click', async () => showResult(await window.gcr.pickAndPasteImages(), '✓ Đã dán ảnh vào ô chat'));
$('tbToggle').addEventListener('click', () => {
  if (tb) window.gcr.setToolbarCollapsed(!tb.collapsed);
});

// Kéo thả ảnh từ máy vào thanh công cụ → dán vào ô chat
const bar = $('toolbar');
const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
bar.addEventListener('dragover', (e) => {
  if (!hasFiles(e) || !state || state.mode !== 'messages') return;
  e.preventDefault();
  bar.classList.add('dragover');
});
bar.addEventListener('dragleave', (e) => {
  if (!bar.contains(e.relatedTarget)) bar.classList.remove('dragover');
});
bar.addEventListener('drop', async (e) => {
  bar.classList.remove('dragover');
  if (!hasFiles(e)) return;
  e.preventDefault();
  showResult(await window.gcr.pasteDroppedFiles(e.dataTransfer.files), '✓ Đã dán ảnh vào ô chat');
});

window.gcr.onToolbar((d) => {
  tb = d;
  renderToolbar();
});
window.gcr.getToolbar().then((d) => {
  if (d) {
    tb = d;
    renderToolbar();
  }
});

// ---------------- khởi động ----------------
window.gcr.onState((s) => {
  state = s;
  if (!dragId) render(); // đang kéo thả thì đợi thả xong mới vẽ lại
  renderToolbar();
});

window.gcr.getState().then((s) => {
  if (s) {
    state = s;
    render();
    renderToolbar();
  }
});
