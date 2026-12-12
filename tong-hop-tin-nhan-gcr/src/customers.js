// src/customers.js
// Khách hàng + gắn nhãn thủ công (Bản 1B). Đọc/ghi qua store.js:
//   customers.json: id, accountId, key, name, phone, nameEditedByUser, label, labelSetAt, createdAt, updatedAt
//                   + (thêm) address, nameSource, auto, suggest, promptLabel, seenPhone
//     auto     : { name, phone, address } = true khi app TỰ ĐIỀN từ tin nhắn, chưa được nhân viên xác nhận
//     suggest  : giá trị mới tìm thấy trong tin nhắn nhưng KHÔNG ghi đè (vì đã được xác nhận trước đó)
//     promptLabel: đang nhắc nhân viên chọn nhãn (khách vừa gửi SĐT)
//   events.jsonl  : mỗi lần đổi nhãn (kể cả tự đổi) ghi 1 dòng label_changed
// Định danh khách = accountId + key. Chỉ tạo bản ghi khi người dùng gắn nhãn hoặc sửa tên.

const crypto = require('crypto');
const store = require('./store');
const labels = require('./labels');

const DAY = 24 * 60 * 60 * 1000;
let list = [];

const nowIso = () => new Date().toISOString();

function newId() {
  let id;
  do {
    id = 'c' + crypto.randomBytes(4).toString('hex');
  } while (list.some((c) => c.id === id));
  return id;
}

function normName(s) {
  return String(s || '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
}

function fix(c) {
  if (typeof c.address !== 'string') c.address = '';
  if (typeof c.phone !== 'string') c.phone = '';
  if (!c.nameSource) c.nameSource = c.nameEditedByUser ? 'user' : 'header';
  if (!c.auto || typeof c.auto !== 'object') c.auto = {};
  if (!c.suggest || typeof c.suggest !== 'object') c.suggest = {};
  if (typeof c.promptLabel !== 'boolean') c.promptLabel = false;
  if (typeof c.seenPhone !== 'string') c.seenPhone = '';
  return c;
}

function load() {
  list = store.getCustomers().filter((c) => c && c.id && c.accountId && c.key).map(fix);
}

function save() {
  store.saveCustomers(list);
}

function byId(id) {
  return list.find((c) => c.id === id) || null;
}

function find(accountId, key) {
  return list.find((c) => c.accountId === accountId && c.key === key) || null;
}

function ensure(accountId, key, name) {
  let c = find(accountId, key);
  if (!c) {
    const t = nowIso();
    c = {
      id: newId(),
      accountId,
      key,
      name: String(name || '').slice(0, 80),
      phone: '',
      nameEditedByUser: false,
      label: null,
      labelSetAt: null,
      createdAt: t,
      updatedAt: t,
    };
    fix(c);
    list.push(c);
  }
  return c;
}

// Tên đọc từ trang: chỉ cập nhật khi người dùng chưa sửa tay
function updateDetectedName(accountId, key, name) {
  const c = find(accountId, key);
  name = String(name || '').trim().slice(0, 80);
  if (c && !c.nameEditedByUser && c.nameSource === 'header' && name && c.name !== name) {
    c.name = name;
    c.updatedAt = nowIso();
    save();
  }
}

function edit(accountId, key, detectedName, input) {
  const name = String((input && input.name) || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const phone = String((input && input.phone) || '').replace(/[^\d+ .-]/g, '').trim().slice(0, 20);
  const address = String((input && input.address) || '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!name) throw new Error('Cần nhập tên khách.');
  const c = ensure(accountId, key, detectedName);
  c.name = name;
  c.phone = phone;
  c.address = address;
  c.nameEditedByUser = true;
  c.nameSource = 'user';
  c.auto = {}; // nhân viên đã xem và lưu → coi như đã xác nhận
  c.suggest = {};
  c.updatedAt = nowIso();
  save();
  return c;
}

// Sửa trực tiếp trong màn hình Danh sách khách: chỉ đổi các ô được gửi lên
function editById(id, input) {
  const c = byId(id);
  if (!c) throw new Error('Không tìm thấy khách.');
  input = input || {};
  if ('name' in input) {
    const name = String(input.name || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!name) throw new Error('Tên khách không được để trống.');
    c.name = name;
    c.nameEditedByUser = true;
    c.nameSource = 'user';
    delete c.auto.name;
    delete c.suggest.name;
  }
  if ('phone' in input) {
    c.phone = String(input.phone || '').replace(/[^\d+ .-]/g, '').trim().slice(0, 20);
    delete c.auto.phone;
    delete c.suggest.phone;
  }
  if ('address' in input) {
    c.address = String(input.address || '').replace(/\s+/g, ' ').trim().slice(0, 200);
    delete c.auto.address;
    delete c.suggest.address;
  }
  c.updatedAt = nowIso();
  save();
  return c;
}

function setLabelById(id, labelId) {
  const c = byId(id);
  if (!c) throw new Error('Không tìm thấy khách.');
  return setLabel(c, labelId || null, 'user');
}

// [1B+] Thông tin tự tìm thấy trong tin nhắn của khách: { name, phone, address }
// - Ô đang trống hoặc đang là giá trị tự điền chưa xác nhận → điền/cập nhật (đánh dấu auto)
// - Ô đã được nhân viên xác nhận/sửa mà khác → chỉ đưa vào "gợi ý", không ghi đè
// - Thấy SĐT mới → bật nhắc chọn nhãn (không tự gắn nhãn)
function applyExtracted(accountId, key, headerName, info) {
  info = info || {};
  if (!info.phone && !info.address && !info.name) return { changed: false, prompted: false };
  const c = ensure(accountId, key, headerName);
  let changed = false;
  let prompted = false;
  const put = (field, value) => {
    if (!value) return;
    const cur = c[field] || '';
    const norm = (v) => String(v).replace(/\s+/g, ' ').trim().toLowerCase();
    if (norm(cur) === norm(value)) {
      if (c.suggest[field]) {
        delete c.suggest[field];
        changed = true;
      }
      return;
    }
    const locked = field === 'name' ? c.nameEditedByUser : cur && !c.auto[field];
    if (locked) {
      if (c.suggest[field] !== value) {
        c.suggest[field] = value;
        changed = true;
      }
    } else {
      c[field] = value;
      c.auto[field] = true;
      if (field === 'name') c.nameSource = 'message';
      changed = true;
    }
  };
  put('name', info.name);
  put('phone', info.phone);
  put('address', info.address);
  if (info.phone && info.phoneRaw !== c.seenPhone) {
    c.seenPhone = info.phoneRaw;
    c.promptLabel = true;
    prompted = true;
    changed = true;
  }
  if (changed) {
    c.updatedAt = nowIso();
    save();
  }
  return { changed, prompted };
}

// Nhân viên bấm "✓ Đúng rồi": xác nhận các ô app tự điền
function confirmAuto(c) {
  if (c.auto.name) {
    c.nameEditedByUser = true;
    c.nameSource = 'user';
  }
  c.auto = {};
  c.updatedAt = nowIso();
  save();
}

// Nhân viên bấm "Dùng" ở một gợi ý
function useSuggestion(c, field) {
  if (!['name', 'phone', 'address'].includes(field) || !c.suggest[field]) return;
  c[field] = c.suggest[field];
  delete c.suggest[field];
  delete c.auto[field];
  if (field === 'name') {
    c.nameEditedByUser = true;
    c.nameSource = 'user';
  }
  c.updatedAt = nowIso();
  save();
}

function dismissPrompt(c) {
  if (!c.promptLabel) return;
  c.promptLabel = false;
  c.updatedAt = nowIso();
  save();
}

function labelName(id) {
  const l = id ? labels.byId(id) : null;
  return l ? l.name : null;
}

// Mỗi khách chỉ 1 nhãn. labelId = null là bỏ nhãn. by: 'user' | 'auto'
function setLabel(c, labelId, by, fromNameOverride) {
  if (labelId && !labels.byId(labelId)) throw new Error('Không tìm thấy nhãn.');
  const from = c.label || null;
  if (from === (labelId || null)) return c;
  const t = nowIso();
  const fromName = fromNameOverride !== undefined ? fromNameOverride : labelName(from);
  c.label = labelId || null;
  c.labelSetAt = labelId ? t : null;
  c.updatedAt = t;
  if (by !== 'auto') c.promptLabel = false; // nhân viên đã chọn nhãn → tắt nhắc
  save();
  store.appendEvent({
    ts: t,
    type: 'label_changed',
    customerId: c.id,
    accountId: c.accountId,
    from: fromName,
    to: labelName(labelId),
    fromId: from,
    toId: labelId || null,
    by: by === 'auto' ? 'auto' : 'user',
  });
  return c;
}

function setLabelFor(accountId, key, detectedName, labelId) {
  const c = labelId ? ensure(accountId, key, detectedName) : find(accountId, key);
  if (!c) return null;
  if ((c.label || null) === (labelId || null) && c.promptLabel) {
    // bấm lại đúng nhãn đang có = xác nhận giữ nhãn → tắt nhắc
    c.promptLabel = false;
    save();
    return c;
  }
  return setLabel(c, labelId, 'user');
}

// Quy tắc tự đổi: đủ N ngày tính từ lúc gắn → đổi sang nhãn đích
function applyRules(nowMs) {
  const now = nowMs || Date.now();
  let changed = 0;
  for (const c of list) {
    if (!c.label || !c.labelSetAt) continue;
    const r = labels.ruleFor(c.label);
    if (!r) continue;
    if (Date.parse(c.labelSetAt) + r.days * DAY <= now) {
      setLabel(c, r.to.id, 'auto');
      changed += 1;
    }
  }
  return changed;
}

// Thông tin tự đổi sắp tới của một khách (để hiện "còn N ngày nữa...")
function autoChangeOf(c, nowMs) {
  if (!c || !c.label || !c.labelSetAt) return null;
  const r = labels.ruleFor(c.label);
  if (!r) return null;
  const at = Date.parse(c.labelSetAt) + r.days * DAY;
  const daysLeft = Math.max(0, Math.ceil((at - (nowMs || Date.now())) / DAY));
  return { at: new Date(at).toISOString(), daysLeft, to: r.to.name };
}

// Trước khi xoá nhãn: bỏ nhãn đó khỏi mọi khách (có ghi nhật ký)
function clearLabel(labelId) {
  const name = labelName(labelId);
  for (const c of list) if (c.label === labelId) setLabel(c, null, 'user', name);
}

function view(c, accountNameOf) {
  if (!c) return null;
  const l = c.label ? labels.byId(c.label) : null;
  return {
    id: c.id,
    accountId: c.accountId,
    accountName: accountNameOf ? accountNameOf(c.accountId) : '',
    key: c.key,
    name: c.name,
    phone: c.phone,
    address: c.address,
    auto: Object.assign({}, c.auto),
    suggest: Object.assign({}, c.suggest),
    promptLabel: c.promptLabel,
    nameEditedByUser: c.nameEditedByUser,
    label: c.label,
    labelName: l ? l.name : '',
    labelColor: l ? l.color : '',
    labelSetAt: c.labelSetAt,
    autoChange: autoChangeOf(c),
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

function all() {
  return list.slice();
}

module.exports = {
  normName,
  load,
  byId,
  find,
  updateDetectedName,
  edit,
  applyExtracted,
  editById,
  setLabelById,
  confirmAuto,
  useSuggestion,
  dismissPrompt,
  setLabelFor,
  applyRules,
  autoChangeOf,
  clearLabel,
  view,
  all,
};
