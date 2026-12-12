// src/labels.js
// Nhãn khách hàng + quy tắc tự đổi nhãn. Đọc/ghi qua store.js (labels.json).
// labels.json: { labels: [{ id, name, color }], rules: [{ from, to, days }] }
// Quy tắc dùng TÊN nhãn (như SPEC), đổi tên nhãn thì quy tắc tự cập nhật theo.

const crypto = require('crypto');
const store = require('./store');

const DEFAULT_LABELS = [
  { name: 'Khách đã chốt đơn', color: '#16a34a' },
  { name: 'Khách cũ', color: '#6b7280' },
  { name: 'Bom hàng / cần lưu ý', color: '#dc2626' },
  { name: 'Khách sửa giày / bảo hành', color: '#2563eb' },
  { name: 'Hoàn giày', color: '#f59e0b' },
];
// Nhãn mặc định đã từng thêm (để không thêm lại nhãn người dùng đã cố ý xoá)
const FIRST_DEFAULTS = ['Khách đã chốt đơn', 'Khách cũ', 'Bom hàng / cần lưu ý', 'Khách sửa giày / bảo hành'];

const DEFAULT_RULES = [{ from: 'Khách đã chốt đơn', to: 'Khách cũ', days: 7 }];

let data = null;

function newId() {
  let id;
  do {
    id = 'l' + crypto.randomBytes(3).toString('hex');
  } while (data && data.labels.some((l) => l.id === id));
  return id;
}

function save() {
  store.saveLabels(data);
}

function load() {
  const d = store.getLabels(null);
  if (d && Array.isArray(d.labels)) {
    data = {
      labels: d.labels
        .filter((l) => l && l.id && l.name)
        .map((l) => ({ id: String(l.id), name: String(l.name), color: cleanColor(l.color) || '#6b7280' })),
      rules: Array.isArray(d.rules)
        ? d.rules.filter((r) => r && r.from && r.to && Number(r.days) > 0)
        : DEFAULT_RULES.slice(),
      seeded: Array.isArray(d.seeded) ? d.seeded.map(String) : FIRST_DEFAULTS.slice(),
    };
    // Bản cập nhật có nhãn mặc định mới (ví dụ "Hoàn giày") → thêm 1 lần
    let added = false;
    for (const l of DEFAULT_LABELS) {
      if (data.seeded.includes(l.name)) continue;
      if (!byName(l.name)) data.labels.push({ id: newId(), name: l.name, color: l.color });
      data.seeded.push(l.name);
      added = true;
    }
    if (added || !Array.isArray(d.seeded)) save();
  } else {
    data = {
      labels: [],
      rules: DEFAULT_RULES.map((r) => Object.assign({}, r)),
      seeded: DEFAULT_LABELS.map((l) => l.name),
    };
    for (const l of DEFAULT_LABELS) data.labels.push({ id: newId(), name: l.name, color: l.color });
    save();
  }
  return data;
}

function getAll() {
  return JSON.parse(JSON.stringify(data));
}

function byId(id) {
  return data.labels.find((l) => l.id === id) || null;
}

function byName(name) {
  const n = String(name || '').trim().toLowerCase();
  return data.labels.find((l) => l.name.toLowerCase() === n) || null;
}

function cleanColor(c) {
  c = String(c || '').trim();
  return /^#[0-9a-fA-F]{6}$/.test(c) ? c.toLowerCase() : '';
}

function cleanName(name, exceptId) {
  name = String(name || '').replace(/\s+/g, ' ').trim();
  if (!name) throw new Error('Cần nhập tên nhãn.');
  if (name.length > 40) throw new Error('Tên nhãn tối đa 40 ký tự.');
  const dup = byName(name);
  if (dup && dup.id !== exceptId) throw new Error('Đã có nhãn tên này.');
  return name;
}

function add(name, color) {
  const l = { id: newId(), name: cleanName(name), color: cleanColor(color) || '#6b7280' };
  data.labels.push(l);
  save();
  return l;
}

function rename(id, name) {
  const l = byId(id);
  if (!l) throw new Error('Không tìm thấy nhãn.');
  const newName = cleanName(name, id);
  const old = l.name;
  l.name = newName;
  for (const r of data.rules) {
    if (r.from === old) r.from = newName;
    if (r.to === old) r.to = newName;
  }
  save();
  return { old, name: newName };
}

function setColor(id, color) {
  const l = byId(id);
  const c = cleanColor(color);
  if (!l || !c) throw new Error('Màu không hợp lệ.');
  l.color = c;
  save();
}

// Xoá nhãn (customers.js phải bỏ nhãn khỏi khách TRƯỚC khi gọi hàm này)
function remove(id) {
  const l = byId(id);
  if (!l) return null;
  data.labels = data.labels.filter((x) => x.id !== id);
  data.rules = data.rules.filter((r) => r.from !== l.name && r.to !== l.name);
  save();
  return l;
}

// Quy tắc tự đổi đang áp cho một nhãn (theo id), kèm id nhãn đích
function ruleFor(labelId) {
  const l = byId(labelId);
  if (!l) return null;
  const r = data.rules.find((x) => x.from === l.name);
  if (!r) return null;
  const to = byName(r.to);
  return to ? { days: Number(r.days), to } : null;
}

module.exports = {
  DEFAULT_LABELS,
  DEFAULT_RULES,
  load,
  getAll,
  byId,
  byName,
  add,
  rename,
  setColor,
  remove,
  ruleFor,
};
