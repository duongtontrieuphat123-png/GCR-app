// src/adapters/threads.js
const generic = require('./generic');

module.exports = {
  id: 'threads',
  name: 'Threads',
  messagesUrl: 'https://www.threads.com/',
  commentsUrl: 'https://www.threads.com/activity',
  // Threads đăng nhập qua Instagram nên cho phép cả instagram.com
  domains: ['threads.com', 'threads.net', 'instagram.com'],
  color: '#000000',

  // Threads có tin nhắn trên web từ 5/2026 nhưng chưa rõ đường dẫn,
  // nên app tự tìm link "Tin nhắn" ở trang chủ rồi nhớ lại cho lần sau.
  messagesOnly: {
    hosts: ['www.threads.com', 'threads.com', 'www.threads.net', 'threads.net'],
    allowPaths: ['/messages', '/direct', '/inbox', '/login', '/accounts'],
    allowExact: ['/'],
    homePaths: [],
    navLinks: ['/', '/search', '/activity'],
    navSelectors: [],
    hideTexts: [],
    hideSelectors: [],
    findMessagesLink: { paths: ['/messages', '/direct', '/inbox'], labels: ['messages', 'tin nhắn', 'direct'] },
  },

  // Chế độ Bình luận: trang Hoạt động, ẩn menu bên trái, có nút quay lại khi mở bài
  commentsOnly: {
    hosts: ['www.threads.com', 'threads.com', 'www.threads.net', 'threads.net'],
    allowPaths: [],
    allowExact: [],
    homePaths: [],
    allowOther: true,
    navLinks: ['/', '/search', '/activity'],
    navSelectors: [],
    hideTexts: [],
    hideSelectors: [],
    backButton: { label: '← Hoạt động' },
  },

  parseUnread(title) {
    return generic.parseTitleCount(title);
  },

  // [Bản 1B] Trả về { key, name } hoặc null (mức cố gắng tốt nhất)
  async getCurrentConversation(webContents) {
    return generic.detectConversation(webContents, {
      keyFromUrl: (u) => {
        const m = u.pathname.match(/^\/(?:messages|direct|inbox)\/(?:t\/)?([A-Za-z0-9_-]{5,})/);
        return m ? m[1] : null;
      },
      probe: {},
    });
  },

  // [1B+] Tin nhắn đang hiện trên màn hình: [{ side: 'customer'|'shop'|'unknown', text }]
  async getVisibleMessages(webContents) {
    return generic.readVisibleMessages(webContents, {});
  },
};
