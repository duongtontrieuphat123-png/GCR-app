// preload/channel.js
// Preload cho trang của nền tảng (tối thiểu).
// Chỉ chuyển ra ngoài: dữ liệu thông báo. (Số chưa đọc đọc từ tiêu đề trang ở main.)
// [Bản 1B] sẽ thêm kết quả getCurrentConversation().
// KHÔNG đưa bất kỳ API Node nào cho trang web.

const { contextBridge, ipcRenderer, webFrame } = require('electron');

let nextId = 1;

// Cầu nối tối thiểu cho trang: chỉ có 1 hàm gửi thông báo
contextBridge.exposeInMainWorld('__gcrBridge', {
  notify(data) {
    const id = nextId++;
    const d = data && typeof data === 'object' ? data : {};
    ipcRenderer.send('ch:notify', {
      id,
      title: String(d.title == null ? '' : d.title).slice(0, 200),
      body: String(d.body == null ? '' : d.body).slice(0, 500),
    });
    return id;
  },
});

// Thay Notification của trang để app tự hiện thông báo Windows có tên tài khoản
const PATCH = `(() => {
  if (window.__gcrPatched) return;
  window.__gcrPatched = true;
  const bridge = window.__gcrBridge;
  if (!bridge) return;
  const live = new Map();
  class GcrNotification extends EventTarget {
    constructor(title, options) {
      super();
      options = options || {};
      this.title = String(title == null ? '' : title);
      this.body = String(options.body == null ? '' : options.body);
      this.tag = String(options.tag || '');
      this.data = options.data;
      this.icon = options.icon || '';
      this.onclick = null; this.onclose = null; this.onshow = null; this.onerror = null;
      const id = bridge.notify({ title: this.title, body: this.body });
      live.set(id, this);
      if (live.size > 100) live.delete(live.keys().next().value);
      setTimeout(() => {
        const ev = new Event('show');
        if (typeof this.onshow === 'function') try { this.onshow(ev); } catch (e) {}
        this.dispatchEvent(ev);
      }, 0);
    }
    close() {}
    static get permission() { return 'granted'; }
    static requestPermission(cb) {
      if (typeof cb === 'function') try { cb('granted'); } catch (e) {}
      return Promise.resolve('granted');
    }
  }
  Object.defineProperty(GcrNotification, 'maxActions', { value: 0 });
  window.__gcrNotifClick = (id) => {
    const n = live.get(id);
    if (!n) return;
    const ev = new Event('click', { cancelable: true });
    if (typeof n.onclick === 'function') try { n.onclick.call(n, ev); } catch (e) {}
    n.dispatchEvent(ev);
  };
  try { window.Notification = GcrNotification; } catch (e) {}
  try {
    if (window.ServiceWorkerRegistration) {
      ServiceWorkerRegistration.prototype.showNotification = function (title, options) {
        options = options || {};
        bridge.notify({ title: String(title == null ? '' : title), body: String(options.body == null ? '' : options.body) });
        return Promise.resolve();
      };
      ServiceWorkerRegistration.prototype.getNotifications = function () { return Promise.resolve([]); };
    }
  } catch (e) {}
})();`;

function patch() {
  webFrame.executeJavaScript(PATCH).catch(() => {});
}

patch();
window.addEventListener('DOMContentLoaded', patch);

// Người dùng bấm thông báo Windows → gọi onclick của trang (để trang mở đúng hội thoại)
ipcRenderer.on('ch:notification-click', (_e, id) => {
  const n = Number(id);
  if (!Number.isInteger(n)) return;
  webFrame.executeJavaScript(`window.__gcrNotifClick && window.__gcrNotifClick(${n})`).catch(() => {});
});
