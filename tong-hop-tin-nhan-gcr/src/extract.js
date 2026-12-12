// src/extract.js
// Tách Tên người nhận, SĐT, Địa chỉ từ các tin nhắn CỦA KHÁCH đang hiện trên màn hình.
// Chỉ chạy trên máy, không lưu tin nhắn. Mức cố gắng tốt nhất: luôn để nhân viên kiểm tra.
//
// extractInfo(messages) → { name, phone, address }  (chuỗi rỗng nếu không thấy)
// messages: [{ side: 'customer' | 'shop', text }] theo thứ tự cũ → mới.

// Số di động VN: 0 + (3|5|7|8|9) + 8 số, hoặc +84 / 84 thay cho số 0. Cho phép dấu cách . -
const PHONE_RE = /(?<![\d+])(?:\+?84|0)[\s.\-]?([35789])(?:[\s.\-]?\d){8}(?!\d)/g;

const ADDR_WORDS = [
  'số nhà', 'so nha', 'đường', 'duong', 'phố', 'ngõ', 'ngo', 'ngách', 'ngach', 'hẻm', 'hem', 'kiệt', 'kiet',
  'thôn', 'thon', 'ấp', 'xóm', 'xom', 'tổ', 'khu phố', 'kp', 'khu', 'chung cư', 'chung cu', 'tòa', 'toà', 'lô',
  'phường', 'phuong', 'xã', 'thị trấn', 'thi tran', 'quận', 'quan', 'huyện', 'huyen', 'thị xã', 'thi xa',
  'tỉnh', 'tinh', 'thành phố', 'thanh pho', 'tp', 'tphcm', 'hcm', 'hồ chí minh', 'ho chi minh', 'sài gòn', 'sai gon',
  'hà nội', 'ha noi', 'hn', 'đà nẵng', 'da nang', 'cần thơ', 'can tho', 'hải phòng', 'hai phong', 'huế', 'hue',
  'bình dương', 'binh duong', 'đồng nai', 'dong nai', 'biên hòa', 'bien hoa', 'thủ đức', 'thu duc', 'vũng tàu',
  'vung tau', 'nha trang', 'đà lạt', 'da lat', 'buôn ma thuột', 'quy nhơn', 'vinh', 'long an', 'tây ninh', 'bắc ninh',
];
// Viết tắt: P.1, P12, Q.1, Q1, H., TX., TT., Đ.
const ADDR_ABBR = /(^|[\s,(])(p|q|h|tx|tt|đ|d)\s?\.?\s?\d{1,2}\b|(^|[\s,(])(p|q|tp|tx|tt|h)\.\s?\p{L}/giu;
const ADDR_LABEL =
  /^(địa chỉ|dia chi|đ\/c|đc|dc|d\/c|add|address|(?:giao|gửi|gui|ship|chuyển|chuyen)\s+(?:hàng\s+|hang\s+)?(?:tới|toi|đến|den|về|ve|cho|ra))\s*[:\-–]?\s*/iu;
// Lời nói đệm sau nhãn địa chỉ: "giúp em:", "cho mình nha:"...
const ADDR_FILLER = /^(?:giúp|giup|dùm|dum|hộ|ho|cho)?\s*(?:em|mình|minh|anh|chị|chi|tớ|to|t)?\s*(?:nha|nhé|nhe|ạ|a)?\s*[:\-–]\s*/iu;
const NAME_LABEL = /^(tên người nhận|ten nguoi nhan|người nhận|nguoi nhan|tên|ten|họ tên|ho ten|name)\s*[:\-–]\s*/iu;
const PHONE_LABEL = /^(sđt|sdt|số điện thoại|so dien thoai|đt|dt|phone|tel|zalo)\s*[:\-–]?\s*/iu;

function normPhone(raw) {
  let d = String(raw).replace(/\D/g, '');
  if (d.startsWith('84')) d = '0' + d.slice(2);
  return /^0[35789]\d{8}$/.test(d) ? d : '';
}

function fmtPhone(d) {
  return d ? `${d.slice(0, 4)} ${d.slice(4, 7)} ${d.slice(7)}` : '';
}

function findPhones(text) {
  const out = [];
  for (const m of String(text).matchAll(PHONE_RE)) {
    const p = normPhone(m[0]);
    if (p) out.push({ phone: p, index: m.index, raw: m[0] });
  }
  return out;
}

function addrScore(line) {
  const l = ' ' + line.toLowerCase() + ' ';
  let s = 0;
  for (const w of ADDR_WORDS) {
    const re = new RegExp('(^|[\\s,./(])' + w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=[\\s,./)]|$)', 'iu');
    if (re.test(l)) s += 1;
  }
  const abbr = line.match(ADDR_ABBR);
  if (abbr) s += abbr.length;
  if (/(^|\s)\d{1,4}[a-z]?(\/\d{1,4}[a-z]?)*\s+\p{L}/iu.test(line)) s += 1; // "12 Lê Lợi", "12/3A Nguyễn..."
  if (/,/.test(line)) s += 0.5;
  return s;
}

function looksLikeName(s) {
  s = s.trim();
  if (s.length < 4 || s.length > 40 || /\d/.test(s)) return false;
  const words = s.split(/\s+/);
  if (words.length < 2 || words.length > 5) return false;
  if (!words.every((w) => /^\p{Lu}[\p{Ll}]*$/u.test(w))) return false;
  return addrScore(s) < 1;
}

// Bỏ lời đệm trước số nhà ("em tới 5 Trần Hưng Đạo" → "5 Trần Hưng Đạo") và cuối câu ("nha", "ạ")
function tidyAddress(v) {
  v = v.replace(/\s+(?:nha|nhé|nhe|nhaa|ạ|a|ak|nhen|giúp em|giup em|với|voi)[\s.!]*$/iu, '');
  const m = v.match(/^((?:\S+\s+){0,3}?)(\d.*)$/u);
  if (m && m[1] && addrScore(m[1]) < 1) v = m[2];
  return clean(v);
}

// "Em tên Hùng", "mình tên là Ngọc Anh"
const NAME_INLINE = /(?:^|[\s,.])(?:em|mình|minh|anh|chị|chi|tôi|toi|tớ|cháu|chau)?\s*tên\s+(?:là\s+|la\s+)?(\p{Lu}\p{Ll}*(?:\s+\p{Lu}\p{Ll}*){0,4})/u;

function clean(s) {
  return String(s || '')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,.;:\-–|•]+|[\s,.;:\-–|•]+$/g, '')
    .trim();
}

// Tách 1 tin nhắn thành các đoạn (theo dòng, rồi theo " - " / " | " / ";")
function segments(text) {
  const out = [];
  for (const line of String(text).split(/\r?\n/)) {
    for (const part of line.split(/\s[-–|]\s|;|\s{3,}/)) {
      const t = part.trim();
      if (t) out.push(t);
    }
  }
  return out;
}

function extractFromMessage(text) {
  const r = { name: '', phone: '', address: '' };
  const phones = findPhones(text);
  if (phones.length) r.phone = phones[phones.length - 1].phone;

  let bestAddr = '';
  let bestScore = 0;
  const segs = segments(text);
  for (let i = 0; i < segs.length; i++) {
    let seg = segs[i];
    // bỏ SĐT ra khỏi đoạn
    for (const p of findPhones(seg)) seg = seg.replace(p.raw, ' ');
    seg = seg.replace(PHONE_LABEL, '');
    const nameM = seg.match(NAME_LABEL);
    if (nameM) {
      const v = clean(seg.slice(nameM[0].length));
      if (v && !/\d/.test(v) && v.length <= 40) r.name = v;
      continue;
    }
    const addrM = seg.match(ADDR_LABEL);
    if (addrM) {
      // "Địa chỉ: ..." có thể kéo sang dòng sau
      let v = clean(seg.slice(addrM[0].length).replace(ADDR_FILLER, ''));
      const next = segs[i + 1];
      if (next && addrScore(next) >= 1 && !NAME_LABEL.test(next) && !findPhones(next).length) v = clean(v + ', ' + next);
      if (v) {
        bestAddr = v;
        bestScore = 99;
      }
      continue;
    }
    const sc = addrScore(seg);
    if (sc >= 2 && sc >= bestScore && bestScore < 99) {
      // ghép với đoạn kế tiếp nếu cũng là địa chỉ (địa chỉ viết 2 dòng)
      let v = clean(seg);
      const next = segs[i + 1];
      if (next && addrScore(next) >= 1.5 && !findPhones(next).length && !NAME_LABEL.test(next)) {
        v = clean(v + ', ' + next);
        i += 1;
      }
      bestAddr = v;
      bestScore = sc;
      continue;
    }
    if (!r.name && looksLikeName(clean(seg))) r.name = clean(seg);
  }
  if (!r.name) {
    const m = String(text).match(NAME_INLINE);
    if (m) r.name = clean(m[1]);
  }
  bestAddr = bestAddr ? tidyAddress(bestAddr) : '';
  if (bestAddr.length >= 6 && bestAddr.length <= 200) r.address = bestAddr;
  return r;
}

// Lấy thông tin mới nhất từ các tin của khách. Tên chỉ lấy khi đi cùng SĐT hoặc địa chỉ
// (tránh lấy nhầm câu chào), hoặc có ghi rõ "Tên: ...".
function extractInfo(messages) {
  const res = { name: '', phone: '', address: '', phoneRaw: '' };
  const list = (messages || []).filter((m) => m && m.side === 'customer' && m.text);
  for (const m of list) {
    const r = extractFromMessage(m.text);
    if (r.phone) res.phone = r.phone;
    if (r.address) res.address = r.address;
    if (r.name && (r.phone || r.address || NAME_LABEL.test(m.text.trim()))) res.name = r.name;
  }
  res.phoneRaw = res.phone;
  res.phone = fmtPhone(res.phone);
  return res;
}

module.exports = { extractInfo, extractFromMessage, normPhone, fmtPhone, findPhones };
