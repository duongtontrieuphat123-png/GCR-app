// src/store.js
// MỌI thao tác đọc/ghi dữ liệu của app đều đi qua file này.
// Sau này muốn đổi sang SQLite thì chỉ cần viết lại file này, giữ nguyên tên các hàm xuất ra.

const fs = require('fs');
const path = require('path');

let userDataDir = null;
let dataDir = null;

const DEFAULT_SETTINGS = {
  autoStartInitialized: false, // đã bật "Tự chạy khi bật máy" lần đầu hay chưa
  trayHintShown: false, // đã báo "app vẫn chạy dưới khay" hay chưa
  toolbarCollapsed: false, // [Bản 2] thanh tin nhắn mẫu / ảnh mẫu đang thu gọn
  customerPanelCollapsed: false, // [1B] khung khách hàng đang thu gọn
  pendingPartitionDeletes: [], // id tài khoản đã xoá, cần dọn thư mục phiên đăng nhập
  // [Chừa cho bản 4] API cục bộ cho AI trên cùng máy. Mặc định TẮT, chỉ 127.0.0.1, bắt buộc token, chỉ đọc.
  localApi: { enabled: false, port: 0, token: '' },
};

function init(userDataPath) {
  userDataDir = userDataPath;
  dataDir = path.join(userDataPath, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
}

function getDataDir() {
  return dataDir;
}

function fileOf(name) {
  if (!dataDir) throw new Error('store chưa được init');
  return path.join(dataDir, name);
}

function clone(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}

// Đọc JSON. Nếu file chính hỏng thì đọc bản .bak.
// Trả về fallback nếu chưa từng có file.
function readJson(name, fallback) {
  const main = fileOf(name);
  const bak = main + '.bak';
  const mainExists = fs.existsSync(main);
  for (const p of [main, bak]) {
    try {
      if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'));
    } catch (_) {
      /* thử file kế tiếp */
    }
  }
  // Có file nhưng cả 2 đều hỏng: cất lại để không mất hẳn
  if (mainExists) {
    try {
      fs.renameSync(main, `${main}.hong-${Date.now()}`);
    } catch (_) {}
  }
  return clone(fallback);
}

// Ghi JSON an toàn: ghi file tạm → đổi tên → chép sang .bak
function writeJson(name, data) {
  const main = fileOf(name);
  const tmp = main + '.tmp';
  const text = JSON.stringify(data, null, 2);
  try {
    fs.writeFileSync(tmp, text, 'utf8');
    fs.renameSync(tmp, main);
  } catch (_) {
    fs.writeFileSync(main, text, 'utf8');
    try {
      fs.unlinkSync(tmp);
    } catch (_) {}
  }
  try {
    fs.copyFileSync(main, main + '.bak');
  } catch (_) {}
}

// ---------- accounts.json ----------
// Trả về null nếu chưa từng có (lần chạy đầu)
function getAccounts() {
  const list = readJson('accounts.json', null);
  return Array.isArray(list) ? list : null;
}

function saveAccounts(list) {
  writeJson('accounts.json', list);
}

// ---------- settings.json ----------
function getSettings() {
  const s = readJson('settings.json', {});
  return Object.assign(clone(DEFAULT_SETTINGS), s && typeof s === 'object' ? s : {});
}

function saveSettings(settings) {
  writeJson('settings.json', settings);
}

// ---------- customers.json (dùng ở bản 1B) ----------
// Mỗi khách: id, accountId, key, name, phone, nameEditedByUser, label, labelSetAt, createdAt, updatedAt
function getCustomers() {
  const list = readJson('customers.json', []);
  return Array.isArray(list) ? list : [];
}

function saveCustomers(list) {
  writeJson('customers.json', list);
}

// ---------- labels.json (dùng ở bản 1B) ----------
function getLabels(fallback) {
  return readJson('labels.json', fallback);
}

function saveLabels(data) {
  writeJson('labels.json', data);
}

// ---------- events.jsonl: nhật ký chỉ ghi thêm ----------
function appendEvent(evt) {
  const p = fileOf('events.jsonl');
  const line = JSON.stringify(Object.assign({ ts: new Date().toISOString() }, evt)) + '\n';
  fs.appendFileSync(p, line, 'utf8');
  try {
    fs.copyFileSync(p, p + '.bak');
  } catch (_) {}
}

function readEvents() {
  const p = fileOf('events.jsonl');
  if (!fs.existsSync(p)) return [];
  const out = [];
  for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    try {
      out.push(JSON.parse(line));
    } catch (_) {}
  }
  return out;
}

// ---------- [Bản 2] templates.json: tin nhắn mẫu ----------
// { texts: [{ id, name, content }] }  – thứ tự trong mảng = thứ tự nút
function getTemplates() {
  return readJson('templates.json', null);
}

function saveTemplates(data) {
  writeJson('templates.json', data);
}

// ---------- [Bản 2] Ảnh mẫu: images.json + thư mục data/images/ ----------
// images.json: [{ id, name, file }]  – file nằm trong data/images/
const IMAGE_EXT = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.bmp'];

function imagesDir() {
  const d = path.join(dataDir, 'images');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

function getImages() {
  const list = readJson('images.json', []);
  return Array.isArray(list) ? list.filter((x) => x && x.id && x.file) : [];
}

function saveImages(list) {
  writeJson('images.json', list);
}

// Chép một ảnh từ máy vào kho ảnh mẫu, trả về tên file mới
function importImageFile(srcPath, id) {
  const ext = path.extname(String(srcPath)).toLowerCase();
  if (!IMAGE_EXT.includes(ext)) throw new Error('Chỉ nhận ảnh JPG, PNG, WEBP, GIF, BMP.');
  const st = fs.statSync(srcPath);
  if (!st.isFile()) throw new Error('Không phải file ảnh.');
  if (st.size > 25 * 1024 * 1024) throw new Error('Ảnh lớn quá 25 MB.');
  const file = id + ext;
  fs.copyFileSync(srcPath, path.join(imagesDir(), file));
  return file;
}

function imagePath(file) {
  const f = path.basename(String(file || ''));
  return f ? path.join(imagesDir(), f) : '';
}

function deleteImageFile(file) {
  try {
    fs.unlinkSync(imagePath(file));
  } catch (_) {}
}

// ---------- Dọn thư mục phiên đăng nhập của tài khoản đã xoá ----------
// Electron lưu session "persist:acc_<id>" trong userData/Partitions/acc_<id>
function deletePartitionDir(accountId) {
  if (!/^[a-z0-9]+$/.test(String(accountId))) return true;
  const dir = path.join(userDataDir, 'Partitions', 'acc_' + accountId);
  try {
    fs.rmSync(dir, { recursive: true, force: true });
    return !fs.existsSync(dir);
  } catch (_) {
    return false;
  }
}

module.exports = {
  init,
  getDataDir,
  getAccounts,
  saveAccounts,
  getSettings,
  saveSettings,
  getCustomers,
  saveCustomers,
  getLabels,
  saveLabels,
  appendEvent,
  readEvents,
  deletePartitionDir,
  getTemplates,
  saveTemplates,
  IMAGE_EXT,
  getImages,
  saveImages,
  importImageFile,
  imagePath,
  deleteImageFile,
};
