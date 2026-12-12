// src/adapters/tiktok.js
const generic = require('./generic');

module.exports = {
  id: 'tiktok',
  name: 'TikTok',
  messagesUrl: 'https://www.tiktok.com/messages',
  // TikTok Studio có mục Bình luận để xem và trả lời bình luận trên video của mình.
  // Nếu trang này đổi đường dẫn, sửa ở đây hoặc vào https://www.tiktok.com/tiktokstudio rồi bấm "Bình luận".
  commentsUrl: 'https://www.tiktok.com/tiktokstudio/comment',
  domains: ['tiktok.com', 'tiktokv.com'],
  color: '#111111',

  // Chế độ Tin nhắn: chỉ giữ danh sách chat + khung chat
  messagesOnly: {
    hosts: ['www.tiktok.com', 'tiktok.com'],
    allowPaths: ['/messages', '/login', '/signup', '/passport', '/auth', '/logout'],
    allowExact: [],
    homePaths: ['/', '/foryou', '/following', '/explore', '/friends', '/live'],
    navLinks: ['/', '/foryou', '/explore', '/following', '/friends', '/live'],
    navSelectors: [
      '[data-e2e="nav-foryou"]',
      '[data-e2e="nav-explore"]',
      '[data-e2e="nav-following"]',
      '[data-e2e="nav-live"]',
    ],
    hideTexts: [],
    hideSelectors: [],
    findMessagesLink: null,
    // Bấm "Nhắn tin" ở tab Bình luận → mở trang cá nhân rồi tự bấm nút "Message"
    dmOpen: {
      profilePath: '/@{u}',
      labels: ['Message', 'Nhắn tin'],
      selectors: ['[data-e2e="message-button"]'],
    },
  },

  // Chế độ Bình luận: trang Bình luận của TikTok Studio (dùng được cho tài khoản
  // cá nhân 18+). Ẩn thanh "TikTok Studio" trên cùng và menu Studio bên trái.
  commentsOnly: {
    hosts: ['www.tiktok.com', 'tiktok.com'],
    allowPaths: [],
    allowExact: [],
    homePaths: ['/', '/foryou', '/following', '/explore'],
    allowOther: true,
    navLinks: [
      '/tiktokstudio',
      '/tiktokstudio/content',
      '/tiktokstudio/analytics',
      '/tiktokstudio/comment',
      '/tiktokstudio/inspiration',
      '/tiktokstudio/feedback',
    ],
    navSelectors: [],
    topBar: { links: ['/tiktokstudio/upload', '/upload'], texts: ['TikTok Studio', 'Upload', 'Tải lên'], selectors: [] },
    hideTexts: [],
    hideSelectors: [],
    backButton: { label: '← Danh sách bình luận' },
    dmButtons: { profilePattern: '^/@([A-Za-z0-9._]{1,30})/?$', textMustMatch: false, exclude: [], label: '💬 Nhắn tin' },
  },

  parseUnread(title) {
    return generic.parseTitleCount(title);
  },

  // [Bản 1B] Trả về { key, name } hoặc null (mức cố gắng tốt nhất)
  async getCurrentConversation(webContents) {
    return generic.detectConversation(webContents, {
      probe: { profilePattern: '^/@([A-Za-z0-9._]{1,30})/?$' },
    });
  },

  // [1B+] Tin nhắn đang hiện trên màn hình: [{ side: 'customer'|'shop'|'unknown', text }]
  async getVisibleMessages(webContents) {
    return generic.readVisibleMessages(webContents, {});
  },
};
