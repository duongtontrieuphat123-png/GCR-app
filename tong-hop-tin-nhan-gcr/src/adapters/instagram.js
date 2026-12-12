// src/adapters/instagram.js
const generic = require('./generic');

module.exports = {
  id: 'instagram',
  name: 'Instagram',
  messagesUrl: 'https://www.instagram.com/direct/inbox/',
  // Instagram trên máy tính không có trang Thông báo riêng (chỉ là ngăn kéo bật ra),
  // nên mở trang chủ, người dùng bấm biểu tượng trái tim để xem bình luận.
  commentsUrl: 'https://www.instagram.com/',
  domains: ['instagram.com'],
  color: '#d62976',

  // Chế độ Tin nhắn: chỉ giữ danh sách chat + khung chat
  messagesOnly: {
    hosts: ['www.instagram.com', 'instagram.com'],
    // Được ở lại trong tab (tin nhắn + đăng nhập)
    allowPaths: ['/direct', '/accounts', '/challenge', '/auth_platform', '/two_factor', '/oauth', '/consent'],
    allowExact: [],
    // Lỡ về trang chủ → tự quay lại hộp thư
    homePaths: ['/', '/explore', '/reels'],
    // Link nhận diện thanh menu bên trái cần ẩn
    navLinks: ['/', '/explore', '/reels'],
    navSelectors: [],
    // Ẩn dòng Ghi chú phía trên danh sách chat
    hideTexts: ['Your note', 'Ghi chú của bạn'],
    hideSelectors: [],
    findMessagesLink: null,
    // Bấm "Nhắn tin" ở tab Bình luận → mở trang cá nhân rồi tự bấm nút "Message"
    // Không có nút Message (chưa theo dõi nhau) → bấm "…" (Options) → "Send message"
    dmOpen: {
      profilePath: '/{u}/',
      labels: ['Message', 'Nhắn tin', 'Send message', 'Gửi tin nhắn'],
      selectors: [],
      menuLabels: ['Options', 'Tùy chọn', 'Tuỳ chọn', 'More options'],
    },
  },

  // Chế độ Bình luận: Instagram máy tính không có trang bình luận riêng, nên
  // tự bấm trái tim "Thông báo", chỉ giữ bảng thông báo rồi tự chọn nút lọc "Comments"
  // của Instagram (không hiện lượt thích/theo dõi).
  // Bấm vào bình luận → mở bài đăng (ẩn menu, ẩn "Thêm bài viết") + nút quay lại.
  commentsOnly: {
    hosts: ['www.instagram.com', 'instagram.com'],
    allowPaths: [],
    allowExact: [],
    homePaths: ['/explore', '/reels'],
    allowOther: true, // cho mở bài đăng, trang cá nhân ngay trong tab
    navLinks: ['/', '/explore', '/reels'],
    navSelectors: [],
    clickOpen: { paths: ['/'], labels: ['Notifications', 'Thông báo'] },
    panel: { titles: ['Notifications', 'Thông báo'], maxWidth: 560 },
    panelTab: { labels: ['Comments', 'Bình luận'] },
    rowFilter: null,
    // Nút "💬 Nhắn tin" cạnh tên người bình luận
    dmButtons: {
      profilePattern: '^/([A-Za-z0-9._]{1,30})/?$',
      textMustMatch: true,
      exclude: ['explore', 'reels', 'reel', 'p', 'direct', 'accounts', 'stories', 'about', 'legal', 'developer', 'web', 'challenge', 'emails', 'privacy', 'session', 'api', 'tags', 'locations', 'your_activity', 'notifications', '__gcr_dm__'],
      label: '💬 Nhắn tin',
    },
    hideTexts: [
      { text: 'More posts from', maxHeight: 4000, maxWidth: 4000 },
      { text: 'Thêm bài viết từ', maxHeight: 4000, maxWidth: 4000 },
    ],
    hideSelectors: [],
    backButton: { label: '← Danh sách bình luận' },
  },

  parseUnread(title) {
    return generic.parseTitleCount(title);
  },

  // [Bản 1B] key ưu tiên mã hội thoại trong URL /direct/t/<id>, tên đọc từ đầu khung chat
  async getCurrentConversation(webContents) {
    return generic.detectConversation(webContents, {
      keyFromUrl: (u) => {
        const m = u.pathname.match(/^\/direct\/t\/([^/]+)/);
        return m ? m[1] : null;
      },
      requireUrlKey: true,
      probe: {},
    });
  },

  conversationUrl(key) {
    const m = String(key || '').match(/^id:([A-Za-z0-9_-]+)$/);
    return m ? 'https://www.instagram.com/direct/t/' + m[1] + '/' : null;
  },

  // [1B+] Tin nhắn đang hiện trên màn hình: [{ side: 'customer'|'shop'|'unknown', text }]
  async getVisibleMessages(webContents) {
    return generic.readVisibleMessages(webContents, {});
  },
};
