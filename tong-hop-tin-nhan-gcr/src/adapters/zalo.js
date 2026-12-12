// src/adapters/zalo.js
const generic = require('./generic');

module.exports = {
  id: 'zalo',
  name: 'Zalo',
  messagesUrl: 'https://chat.zalo.me',
  commentsUrl: '', // Zalo không có bình luận
  domains: ['zalo.me', 'zaloapp.com', 'zadn.vn'],
  color: '#0068ff',

  // Zalo web vốn chỉ có phần chat nên giữ nguyên
  messagesOnly: null,
  commentsOnly: null,

  parseUnread(title) {
    return generic.parseTitleCount(title);
  },

  // [Bản 1B] Trả về { key, name } hoặc null (mức cố gắng tốt nhất)
  async getCurrentConversation(webContents) {
    return generic.detectConversation(webContents, {
      probe: {},
    });
  },

  // [1B+] Tin nhắn đang hiện trên màn hình: [{ side: 'customer'|'shop'|'unknown', text }]
  async getVisibleMessages(webContents) {
    return generic.readVisibleMessages(webContents, {});
  },
};
