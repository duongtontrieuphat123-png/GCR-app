// src/safety.js
// [1.2.1] Giảm rủi ro bị nền tảng hạn chế:
//  - Đếm số lần mở chat từ tab Bình luận (nút 💬) → nhắc khi nhanh quá / nhiều quá trong ngày
//  - Tự đổi câu chữ (chỉ phần chào và phần kết) khi dán cùng 1 tin mẫu nhiều lần
//  - Công tắc tắt việc tự đọc tin nhắn để điền SĐT / địa chỉ
// Không chặn cứng việc gì, không tự gửi gì.

const store = require('./store');

const DEFAULTS = {
  fastOn: true,
  fastCount: 8, // lần mở chat
  fastMinutes: 10, // trong bao nhiêu phút
  fastRest: 5, // nghỉ bao nhiêu phút
  dayOn: true,
  dayCount: 50, // lần mở chat / ngày / tài khoản
  dayRest: 60, // nghỉ bao nhiêu phút
  varyOn: true, // tự đổi câu chữ tin mẫu
  extractOn: true, // tự đọc tin nhắn để điền SĐT, địa chỉ
};

const LIMITS = {
  fastCount: [1, 200],
  fastMinutes: [1, 240],
  fastRest: [1, 240],
  dayCount: [1, 2000],
  dayRest: [1, 720],
};

const VARY_AFTER = 4; // 4 lần đầu giữ nguyên, từ lần 5 mới đổi
const VARY_WINDOW = 30 * 60 * 1000; // tính trong 30 phút

let settings = null; // object settings chung của app (main.js giữ)
const opens = new Map(); // accountId → [thời điểm mở chat]
const rests = new Map(); // accountId → { until, kind }
const pastes = new Map(); // templateId → [thời điểm dán]
const versionTurn = new Map(); // templateId → lượt dùng phiên bản
const acks = new Map(); // accountId → { fast, day } số lần mở tiếp theo không nhắc lại

// Bấm "Vẫn mở" rồi thì không hỏi lại ngay lần sau:
// nhanh quá → nhắc lại sau 3 lần mở; nhiều trong ngày → nhắc lại sau 10 lần mở
const ACK_SKIP = { fast: 2, day: 9 };

function init(appSettings) {
  settings = appSettings;
  settings.safety = clean(settings.safety);
}

function clean(s) {
  const out = Object.assign({}, DEFAULTS);
  s = s && typeof s === 'object' ? s : {};
  for (const k of Object.keys(DEFAULTS)) {
    if (!(k in s)) continue;
    if (typeof DEFAULTS[k] === 'boolean') out[k] = !!s[k];
    else {
      const n = Math.round(Number(s[k]));
      const [lo, hi] = LIMITS[k];
      if (Number.isFinite(n)) out[k] = Math.max(lo, Math.min(hi, n));
    }
  }
  return out;
}

function get() {
  return Object.assign({}, settings.safety);
}

function set(input) {
  input = input && typeof input === 'object' ? input : {};
  for (const k of Object.keys(LIMITS)) {
    if (!(k in input)) continue;
    const n = Number(input[k]);
    const [lo, hi] = LIMITS[k];
    if (!Number.isInteger(n) || n < lo || n > hi) throw new Error(`Số phải từ ${lo} đến ${hi}.`);
  }
  settings.safety = clean(Object.assign({}, settings.safety, input));
  store.saveSettings(settings);
  return get();
}

// ---------------- đếm lần mở chat ----------------
function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function dayData() {
  let d = settings.safetyDay;
  if (!d || typeof d !== 'object' || d.date !== today() || typeof d.counts !== 'object' || !d.counts) {
    d = { date: today(), counts: {} };
    settings.safetyDay = d;
  }
  return d;
}

function dayCount(accountId) {
  return Number(dayData().counts[accountId]) || 0;
}

function recentOpens(accountId) {
  const s = settings.safety;
  const since = Date.now() - s.fastMinutes * 60000;
  const list = (opens.get(accountId) || []).filter((t) => t > since);
  opens.set(accountId, list);
  return list.length;
}

function restOf(accountId) {
  const r = rests.get(accountId);
  if (r && r.until > Date.now()) return r;
  if (r) rests.delete(accountId);
  return null;
}

// Trước khi mở chat: có cần nhắc không?
//  null = mở luôn
//  { kind: 'rest', remainMs } = đang trong giờ nghỉ
//  { kind: 'fast'|'day', count, rest } = vừa chạm ngưỡng
function check(accountId) {
  const s = settings.safety;
  const r = restOf(accountId);
  if (r) return { kind: 'rest', remainMs: r.until - Date.now(), restKind: r.kind };
  const a = acks.get(accountId) || { fast: 0, day: 0 };
  acks.set(accountId, a);
  if (s.dayOn && dayCount(accountId) >= s.dayCount) {
    if (a.day > 0) {
      a.day -= 1;
    } else {
      return { kind: 'day', count: dayCount(accountId), rest: s.dayRest };
    }
  }
  if (s.fastOn) {
    const n = recentOpens(accountId);
    if (n >= s.fastCount) {
      if (a.fast > 0) a.fast -= 1;
      else return { kind: 'fast', count: n, minutes: s.fastMinutes, rest: s.fastRest };
    } else {
      a.fast = 0;
    }
  }
  return null;
}

function acknowledge(accountId, kind) {
  const a = acks.get(accountId) || { fast: 0, day: 0 };
  if (kind in ACK_SKIP) a[kind] = ACK_SKIP[kind];
  acks.set(accountId, a);
}

function recordOpen(accountId) {
  const list = opens.get(accountId) || [];
  list.push(Date.now());
  opens.set(accountId, list.slice(-500));
  const d = dayData();
  d.counts[accountId] = (Number(d.counts[accountId]) || 0) + 1;
  store.saveSettings(settings);
}

function startRest(accountId, minutes, kind) {
  const until = Date.now() + Math.max(1, Number(minutes) || 1) * 60000;
  rests.set(accountId, { until, kind: kind || 'fast' });
  return until;
}

function endRest(accountId) {
  rests.delete(accountId);
}

function restUntil(accountId) {
  const r = restOf(accountId);
  return r ? r.until : 0;
}

// ---------------- tin nhắn mẫu: nhiều phiên bản + tự đổi câu chữ ----------------
// Trong nội dung mẫu, dòng chỉ có "---" ngăn các cách viết khác nhau → app dùng lần lượt.
function splitVersions(content) {
  return String(content || '')
    .split(/^[ \t]*-{3,}[ \t]*$/m)
    .map((s) => s.trim())
    .filter(Boolean);
}

const EMOJI_TAIL = /(\s*(?:\p{Extended_Pictographic}|️|‍|\^\^|:\)|=\)))+\s*$/u;
const PARTICLE_TAIL = /(\s+)(nhé ạ|nha ạ|nhé|nha|ạ)((?:\s+(?:anh\/chị|anh chị|bạn|anh|chị|em))?)(\s*)([.!…]*)$/i;
const DA_HEAD = /^Dạ(?:\s+vâng)?[,\s]+/;

function pronounOf(text) {
  if (/anh\s*\/\s*chị|anh chị/i.test(text)) return 'anh/chị';
  if (/\bbạn\b/i.test(text)) return 'bạn';
  return 'anh/chị';
}

function lowerFirst(s) {
  // "Anh/chị tham khảo" → "anh/chị tham khảo"; giữ nguyên chữ viết hoa cả từ như "GCR"
  if (s.length > 1 && s[0] !== s[0].toLowerCase() && s[1] === s[1].toLowerCase()) return s[0].toLowerCase() + s.slice(1);
  return s;
}

function upperFirst(s) {
  return s ? s[0].toUpperCase() + s.slice(1) : s;
}

// Đổi phần chào (đầu tin) và phần kết (cuối tin). Không đụng vào giá, size, [..]...
function vary(text, k) {
  const p = pronounOf(text);
  const lines = text.split('\n');

  // --- phần chào ---
  const openers = ['Dạ', 'Dạ vâng,', `Dạ ${p} ơi,`, 'Vâng ạ,'];
  let first = lines[0];
  const hasDa = DA_HEAD.test(first);
  const body = hasDa ? first.replace(DA_HEAD, '') : first;
  const startsGreeting = /^(dạ\s+)?(\S+\s+)?(xin\s+)?chào\b/i.test(first);
  if (!startsGreeting && body) {
    const curIdx = hasDa ? (first.startsWith('Dạ vâng') ? 1 : 0) : -1;
    let idx = (k + 1) % openers.length;
    if (idx === curIdx) idx = (idx + 1) % openers.length;
    const op = openers[idx];
    let rest = op === 'Dạ' ? body : lowerFirst(body);
    // "Dạ anh/chị ơi, anh/chị tham khảo…" → "Dạ anh/chị ơi, tham khảo…"
    if (op.endsWith('ơi,') && rest.toLowerCase().startsWith(p + ' ')) rest = rest.slice(p.length + 1);
    first = op + ' ' + rest;
  }
  lines[0] = first;

  // --- phần kết ---
  const closers = ['ạ', 'nhé', 'nha', `nhé ${p}`, `nha ${p}`, 'nhé ạ'];
  const emojis = ['', ' 😊', ' ❤️'];
  let i = lines.length - 1;
  while (i > 0 && !lines[i].trim()) i--;
  let last = lines[i];
  const em = last.match(EMOJI_TAIL);
  const hadEmoji = !!em;
  if (em) last = last.slice(0, em.index);
  const m = last.match(PARTICLE_TAIL);
  if (m) {
    const cur = (m[2] + (m[3] || '')).toLowerCase().replace(/\s+/g, ' ').trim();
    let idx = (k + 2) % closers.length;
    if (closers[idx].toLowerCase() === cur) idx = (idx + 1) % closers.length;
    const punct = m[5] || '';
    last = last.slice(0, m.index) + ' ' + closers[idx] + punct;
  }
  if (m || hadEmoji) {
    const e = emojis[(k + (hadEmoji ? 1 : 0)) % emojis.length];
    last = last + e;
  }
  lines[i] = last;

  let out = lines.join('\n');
  if (out === text) out = upperFirst(out.replace(EMOJI_TAIL, '')) + (hadEmoji ? '' : ' 😊');
  return out;
}

// Gọi mỗi lần dán tin mẫu. Trả về nội dung sẽ dán.
function textForPaste(templateId, content) {
  const versions = splitVersions(content);
  if (!versions.length) return String(content || '');
  let text = versions[0];
  if (versions.length > 1) {
    const turn = versionTurn.get(templateId) || 0;
    text = versions[turn % versions.length];
    versionTurn.set(templateId, turn + 1);
  }
  const now = Date.now();
  const list = (pastes.get(templateId) || []).filter((t) => t > now - VARY_WINDOW);
  const n = list.length; // số lần đã dán gần đây (chưa tính lần này)
  list.push(now);
  pastes.set(templateId, list.slice(-200));
  if (!settings.safety.varyOn || n < VARY_AFTER) return text;
  return vary(text, n - VARY_AFTER);
}

module.exports = {
  DEFAULTS,
  init,
  get,
  set,
  check,
  recordOpen,
  acknowledge,
  startRest,
  endRest,
  restUntil,
  dayCount,
  textForPaste,
  splitVersions,
  vary,
};
