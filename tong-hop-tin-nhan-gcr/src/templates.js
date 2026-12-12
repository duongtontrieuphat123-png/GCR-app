// src/templates.js
// [Bản 2] Tin nhắn mẫu + Ảnh mẫu (dùng chung cho mọi tài khoản). Đọc/ghi qua store.js.
// App chỉ DÁN vào ô chat, KHÔNG BAO GIỜ tự gửi.

const crypto = require('crypto');
const { nativeImage } = require('electron');
const store = require('./store');

// Nội dung gợi ý – chỗ [..] để chủ tiệm tự điền trong app (chế độ Chỉnh sửa)
const DEFAULT_TEXTS = [
  {
    name: 'Lời chào',
    content: 'Dạ GCR xin chào anh/chị ạ! Anh/chị cần tư vấn mẫu giày nào, size bao nhiêu để shop hỗ trợ nhanh nhất nhé ❤️',
  },
  {
    name: 'Bảng size',
    content:
      'Dạ anh/chị tham khảo bảng size giúp shop ạ (chiều dài bàn chân):\n' +
      '- Size 38: [..] cm\n- Size 39: [..] cm\n- Size 40: [..] cm\n- Size 41: [..] cm\n- Size 42: [..] cm\n- Size 43: [..] cm\n' +
      'Anh/chị đo chân rồi báo shop để tư vấn size chuẩn nhất nhé ạ.',
  },
  {
    name: 'Phí ship',
    content:
      'Dạ phí ship nội thành [..]đ, đi tỉnh [..]đ ạ. Thời gian nhận hàng khoảng [..] ngày. ' +
      'Đơn từ [..]đ shop freeship nhé anh/chị.',
  },
  {
    name: 'STK chuyển khoản',
    content:
      'Dạ anh/chị chuyển khoản giúp shop:\nNgân hàng: [..]\nSố tài khoản: [..]\nChủ tài khoản: [..]\n' +
      'Nội dung: Tên + SĐT\nChuyển xong anh/chị gửi ảnh giao dịch để shop lên đơn liền ạ.',
  },
  {
    name: 'Bảo hành',
    content:
      'Dạ giày bên shop được bảo hành [..] tháng ạ. Nếu có vấn đề gì anh/chị nhắn shop kèm ảnh/video ' +
      'để shop hỗ trợ sửa/đổi nhanh nhất nhé.',
  },
];

let texts = [];
let images = [];
const thumbCache = new Map(); // file → data URL ảnh nhỏ

function newId(prefix, list) {
  let id;
  do {
    id = prefix + crypto.randomBytes(4).toString('hex');
  } while (list.some((x) => x.id === id));
  return id;
}

function load() {
  const d = store.getTemplates();
  if (d && Array.isArray(d.texts)) {
    texts = d.texts
      .filter((t) => t && t.id)
      .map((t) => ({ id: String(t.id), name: String(t.name || ''), content: String(t.content || '') }));
  } else {
    texts = [];
    for (const t of DEFAULT_TEXTS) texts.push({ id: newId('t', texts), name: t.name, content: t.content });
    saveTexts();
  }
  images = store.getImages();
}

function saveTexts() {
  store.saveTemplates({ texts });
}

// ---------------- tin nhắn mẫu ----------------
function cleanText(name, content) {
  name = String(name || '').replace(/\s+/g, ' ').trim();
  content = String(content || '').replace(/\r\n/g, '\n').trim();
  if (!name) throw new Error('Cần nhập tên nút.');
  if (name.length > 30) throw new Error('Tên nút tối đa 30 ký tự.');
  if (!content) throw new Error('Cần nhập nội dung.');
  if (content.length > 2000) throw new Error('Nội dung tối đa 2000 ký tự.');
  return { name, content };
}

function getText(id) {
  return texts.find((t) => t.id === id) || null;
}

function addText(name, content) {
  const v = cleanText(name, content);
  const t = { id: newId('t', texts), name: v.name, content: v.content };
  texts.push(t);
  saveTexts();
  return t;
}

function updateText(id, name, content) {
  const t = getText(id);
  if (!t) throw new Error('Không tìm thấy mẫu.');
  const v = cleanText(name, content);
  t.name = v.name;
  t.content = v.content;
  saveTexts();
  return t;
}

function removeText(id) {
  texts = texts.filter((t) => t.id !== id);
  saveTexts();
}

function reorder(list, ids) {
  if (!Array.isArray(ids) || ids.length !== list.length) return null;
  const set = new Set(ids);
  if (set.size !== list.length || !list.every((x) => set.has(x.id))) return null;
  return ids.map((id) => list.find((x) => x.id === id));
}

function reorderTexts(ids) {
  const r = reorder(texts, ids);
  if (r) {
    texts = r;
    saveTexts();
  }
}

// ---------------- ảnh mẫu ----------------
function getImage(id) {
  return images.find((x) => x.id === id) || null;
}

function addImages(paths) {
  const added = [];
  const errors = [];
  for (const p of paths || []) {
    try {
      const id = newId('i', images);
      const file = store.importImageFile(p, id);
      const base = require('path').basename(String(p)).replace(/\.[^.]+$/, '');
      const img = { id, name: base.slice(0, 40) || 'Ảnh mẫu', file };
      images.push(img);
      added.push(img);
    } catch (err) {
      errors.push(err.message);
    }
  }
  if (added.length) store.saveImages(images);
  return { added: added.length, errors };
}

function renameImage(id, name) {
  const img = getImage(id);
  if (!img) throw new Error('Không tìm thấy ảnh.');
  name = String(name || '').replace(/\s+/g, ' ').trim();
  if (!name) throw new Error('Cần nhập tên ảnh.');
  img.name = name.slice(0, 40);
  store.saveImages(images);
}

function removeImage(id) {
  const img = getImage(id);
  if (!img) return;
  images = images.filter((x) => x.id !== id);
  store.saveImages(images);
  store.deleteImageFile(img.file);
  thumbCache.delete(img.file);
}

function reorderImages(ids) {
  const r = reorder(images, ids);
  if (r) {
    images = r;
    store.saveImages(images);
  }
}

function imagePath(id) {
  const img = getImage(id);
  return img ? store.imagePath(img.file) : '';
}

function thumbOf(img) {
  if (thumbCache.has(img.file)) return thumbCache.get(img.file);
  let url = '';
  try {
    const ni = nativeImage.createFromPath(store.imagePath(img.file));
    if (!ni.isEmpty()) {
      const s = ni.getSize();
      const k = 120 / Math.max(s.width, s.height, 1);
      url = (k < 1 ? ni.resize({ width: Math.round(s.width * k), height: Math.round(s.height * k) }) : ni).toDataURL();
    }
  } catch (_) {}
  thumbCache.set(img.file, url);
  return url;
}

function view() {
  return {
    texts: texts.map((t) => ({ id: t.id, name: t.name, content: t.content })),
    images: images.map((x) => ({ id: x.id, name: x.name, thumb: thumbOf(x) })),
  };
}

module.exports = {
  DEFAULT_TEXTS,
  load,
  view,
  getText,
  addText,
  updateText,
  removeText,
  reorderTexts,
  addImages,
  renameImage,
  removeImage,
  reorderImages,
  imagePath,
};
