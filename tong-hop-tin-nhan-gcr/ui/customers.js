// ui/customers.js – màn hình "Danh sách khách" + Quản lý nhãn (Bản 1B)
'use strict';

const $ = (id) => document.getElementById(id);
let data = { customers: [], labels: [], accounts: [] };

function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
}

function norm(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();
}

function td(text, cls) {
  const e = document.createElement('td');
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

// ---------------- bảng khách ----------------
function renderFilter() {
  const sel = $('fLabel');
  const cur = sel.value;
  sel.textContent = '';
  const opts = [['', 'Tất cả nhãn'], ...data.labels.map((l) => [l.id, l.name])];
  for (const [v, t] of opts) {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = t;
    sel.appendChild(o);
  }
  sel.value = opts.some((o) => o[0] === cur) ? cur : '';
}

// Ô sửa trực tiếp: lưu khi rời ô hoặc bấm Enter, Esc để huỷ
function editCell(c, field, cls, placeholder) {
  const cell = td(null, 'edit');
  const inp = document.createElement('input');
  inp.className = 'cell ' + cls;
  inp.value = c[field] || '';
  inp.placeholder = placeholder;
  inp.maxLength = field === 'address' ? 200 : field === 'phone' ? 20 : 80;
  let orig = inp.value;
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') inp.blur();
    if (e.key === 'Escape') {
      inp.value = orig;
      inp.blur();
    }
  });
  inp.addEventListener('blur', async () => {
    const v = inp.value.trim();
    if (v === orig) return flushLater();
    const r = await window.gcr.updateCustomer(c.id, { [field]: v });
    inp.classList.remove('saved', 'err');
    if (r && r.ok) {
      orig = v;
      inp.classList.add('saved');
      setTimeout(() => inp.classList.remove('saved'), 1200);
    } else {
      inp.classList.add('err');
      alert((r && r.error) || 'Không lưu được.');
      inp.value = orig;
    }
    flushLater();
  });
  cell.appendChild(inp);
  return cell;
}

function labelCell(c) {
  const cell = td(null, 'edit');
  const sel = document.createElement('select');
  sel.className = 'lsel' + (c.label ? '' : ' none');
  if (c.label) sel.style.background = c.labelColor;
  const none = document.createElement('option');
  none.value = '';
  none.textContent = '— Chưa có nhãn';
  sel.appendChild(none);
  for (const l of data.labels) {
    const o = document.createElement('option');
    o.value = l.id;
    o.textContent = l.name;
    sel.appendChild(o);
  }
  sel.value = c.label || '';
  sel.addEventListener('change', async () => {
    const r = await window.gcr.setLabelById(c.id, sel.value || null);
    if (r && !r.ok) alert(r.error || 'Không đổi được nhãn.');
  });
  cell.appendChild(sel);
  return cell;
}

function renderTable() {
  const q = norm($('q').value.trim());
  const f = $('fLabel').value;
  // Chỉ hiện khách ĐÃ có nhãn (khách chưa có nhãn vẫn được giữ thông tin trong máy, chỉ không hiện ở đây)
  const labeled = data.customers.filter((c) => c.label);
  const rows = labeled
    .filter((c) => {
      if (f && c.label !== f) return false;
      if (!q) return true;
      return norm(`${c.name} ${c.phone} ${c.address} ${c.accountName} ${c.labelName}`).includes(q);
    })
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

  const tb = $('rows');
  tb.textContent = '';
  for (const c of rows) {
    const tr = document.createElement('tr');
    tr.appendChild(editCell(c, 'name', 'name', 'Tên khách'));
    tr.appendChild(editCell(c, 'phone', 'phone', 'SĐT'));
    tr.appendChild(editCell(c, 'address', 'addr', 'Địa chỉ'));
    tr.appendChild(td(c.accountName));
    tr.appendChild(labelCell(c));
    tr.appendChild(td(fmtDate(c.labelSetAt)));
    const tdo = td();
    const open = document.createElement('button');
    open.className = 'open';
    open.textContent = '💬 Mở chat';
    open.title = 'Mở cuộc trò chuyện với khách này ở chế độ Tin nhắn';
    open.addEventListener('click', async () => {
      const r = await window.gcr.openCustomer(c.id);
      if (r && !r.ok && r.error) alert(r.error);
    });
    tdo.appendChild(open);
    tr.appendChild(tdo);
    tb.appendChild(tr);
  }
  const empty = $('empty');
  empty.hidden = rows.length > 0;
  empty.textContent = labeled.length
    ? 'Không có khách nào khớp.'
    : 'Chưa có khách nào được gắn nhãn. Mở một cuộc trò chuyện ở chế độ Tin nhắn rồi gắn nhãn ở khung bên phải.';
  $('count').textContent = `${rows.length} / ${labeled.length} khách`;
}

// Đang gõ trong một ô thì chưa vẽ lại bảng (để khỏi mất chữ đang gõ)
let waiting = false;
function editing() {
  const a = document.activeElement;
  return a && a.classList && a.classList.contains('cell');
}
function flushLater() {
  setTimeout(() => {
    if (waiting && !editing()) {
      waiting = false;
      renderTable();
    }
  }, 0);
}

// ---------------- quản lý nhãn ----------------
function showError(r) {
  $('labelError').textContent = r && !r.ok ? r.error || 'Không lưu được.' : '';
}

function renderLabels() {
  const box = $('labelRows');
  box.textContent = '';
  for (const l of data.labels) {
    const used = data.customers.filter((c) => c.label === l.id).length;
    const row = document.createElement('div');
    row.className = 'lrow';
    const name = document.createElement('input');
    name.type = 'text';
    name.maxLength = 40;
    name.value = l.name;
    name.addEventListener('change', async () => showError(await window.gcr.renameLabel(l.id, name.value)));
    const color = document.createElement('input');
    color.type = 'color';
    color.value = l.color;
    color.addEventListener('change', async () => showError(await window.gcr.setLabelColor(l.id, color.value)));
    const u = document.createElement('span');
    u.className = 'used';
    u.textContent = `${used} khách`;
    const del = document.createElement('button');
    del.className = 'del';
    del.textContent = 'Xoá';
    del.addEventListener('click', async () => {
      const msg = used
        ? `Xoá nhãn "${l.name}"? ${used} khách đang có nhãn này sẽ bị bỏ nhãn.`
        : `Xoá nhãn "${l.name}"?`;
      if (confirm(msg)) showError(await window.gcr.removeLabel(l.id));
    });
    row.append(name, color, u, del);
    box.appendChild(row);
  }
}

function loadRules() {
  const rules = data.rules || [];
  $('ruleText').hidden = !rules.length;
  $('ruleText').textContent = rules
    .map((r) => `Tự đổi: "${r.from}" đủ ${r.days} ngày tính từ lúc gắn → chuyển sang "${r.to}".`)
    .join(' ');
}

$('btnLabels').addEventListener('click', () => {
  $('labelsPane').hidden = false;
  showError(null);
  renderLabels();
  loadRules();
});
$('btnCloseLabels').addEventListener('click', () => ($('labelsPane').hidden = true));
$('btnAddLabel').addEventListener('click', async () => {
  const r = await window.gcr.addLabel($('newName').value, $('newColor').value);
  showError(r);
  if (r && r.ok) $('newName').value = '';
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') $('labelsPane').hidden = true;
});

$('q').addEventListener('input', renderTable);
$('fLabel').addEventListener('change', renderTable);

function apply(d) {
  if (!d) return;
  data = d;
  renderFilter();
  if (editing()) waiting = true;
  else renderTable();
  if (!$('labelsPane').hidden) {
    renderLabels();
    loadRules();
  }
}

window.gcr.onCustomersChanged(apply);
window.gcr.listCustomers().then(apply);
