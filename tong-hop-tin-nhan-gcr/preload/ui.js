// preload/ui.js
// Preload cho giao diện app. Chỉ đưa ra các hàm cần thiết, không đưa API Node.

const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('gcr', {
  getState: () => ipcRenderer.invoke('ui:get-state'),
  onState: (cb) => ipcRenderer.on('ui:state', (_e, s) => cb(s)),
  onRenameRequest: (cb) => ipcRenderer.on('ui:rename-request', (_e, id) => cb(id)),
  select: (id) => ipcRenderer.send('ui:select', String(id)),
  setMode: (mode) => ipcRenderer.send('ui:set-mode', String(mode)),
  addAccount: (data) => ipcRenderer.invoke('ui:add-account', data),
  renameAccount: (id, name) => ipcRenderer.invoke('ui:rename-account', String(id), String(name)),
  reorder: (ids) => ipcRenderer.send('ui:reorder', Array.from(ids, String)),
  showAccountMenu: (id) => ipcRenderer.send('ui:account-menu', String(id)),
  setOverlay: (on) => ipcRenderer.send('ui:overlay', !!on),
  setBadge: (dataUrl, total) => ipcRenderer.send('ui:badge', dataUrl || null, Number(total) || 0),

  // [1B] Khung khách hàng
  getCustomer: () => ipcRenderer.invoke('ui:customer-get'),
  onCustomer: (cb) => ipcRenderer.on('ui:customer', (_e, p) => cb(p)),
  setCustomerLabel: (labelId) => ipcRenderer.invoke('ui:customer-label', labelId ? String(labelId) : null),
  editCustomer: (name, phone, address) =>
    ipcRenderer.invoke('ui:customer-edit', { name: String(name), phone: String(phone || ''), address: String(address || '') }),
  confirmCustomer: () => ipcRenderer.invoke('ui:customer-confirm'),
  useSuggestion: (field) => ipcRenderer.invoke('ui:customer-use', String(field)),
  dismissLabelPrompt: () => ipcRenderer.invoke('ui:customer-dismiss'),
  setPanelCollapsed: (on) => ipcRenderer.send('ui:panel-collapse', !!on),
  openCustomers: () => ipcRenderer.send('ui:open-customers'),

  // [1B] Danh sách khách + Quản lý nhãn
  listCustomers: () => ipcRenderer.invoke('cust:list'),
  onCustomersChanged: (cb) => ipcRenderer.on('cust:changed', (_e, d) => cb(d)),
  openCustomer: (id) => ipcRenderer.invoke('cust:open', String(id)),
  updateCustomer: (id, fields) => {
    const f = {};
    for (const k of ['name', 'phone', 'address']) if (fields && k in fields) f[k] = String(fields[k] || '');
    return ipcRenderer.invoke('cust:update', String(id), f);
  },
  setLabelById: (id, labelId) => ipcRenderer.invoke('cust:set-label', String(id), labelId ? String(labelId) : null),

  // [Bản 2] Tin nhắn mẫu / ảnh mẫu (chỉ dán vào ô chat, không tự gửi)
  getToolbar: () => ipcRenderer.invoke('tpl:get'),
  onToolbar: (cb) => ipcRenderer.on('tpl:changed', (_e, d) => cb(d)),
  setToolbarCollapsed: (on) => ipcRenderer.send('tpl:collapse', !!on),
  pasteText: (id) => ipcRenderer.invoke('tpl:paste-text', String(id)),
  pasteImage: (id) => ipcRenderer.invoke('tpl:paste-image', String(id)),
  pickAndPasteImages: () => ipcRenderer.invoke('tpl:pick-and-paste'),
  pasteDroppedFiles: (files) => {
    const paths = [];
    for (const f of Array.from(files || [])) {
      try {
        const p = webUtils.getPathForFile(f);
        if (p) paths.push(p);
      } catch (_) {}
    }
    return ipcRenderer.invoke('tpl:paste-files', paths);
  },
  addTextTemplate: (name, content) => ipcRenderer.invoke('tpl:add-text', String(name), String(content)),
  updateTextTemplate: (id, name, content) => ipcRenderer.invoke('tpl:update-text', String(id), String(name), String(content)),
  removeTextTemplate: (id) => ipcRenderer.invoke('tpl:remove-text', String(id)),
  reorderTextTemplates: (ids) => ipcRenderer.invoke('tpl:reorder-texts', Array.from(ids, String)),
  addImageTemplates: () => ipcRenderer.invoke('tpl:add-images'),
  renameImageTemplate: (id, name) => ipcRenderer.invoke('tpl:rename-image', String(id), String(name)),
  removeImageTemplate: (id) => ipcRenderer.invoke('tpl:remove-image', String(id)),
  reorderImageTemplates: (ids) => ipcRenderer.invoke('tpl:reorder-images', Array.from(ids, String)),
  addLabel: (name, color) => ipcRenderer.invoke('labels:add', String(name), String(color || '')),
  renameLabel: (id, name) => ipcRenderer.invoke('labels:rename', String(id), String(name)),
  setLabelColor: (id, color) => ipcRenderer.invoke('labels:color', String(id), String(color)),
  removeLabel: (id) => ipcRenderer.invoke('labels:remove', String(id)),

  // [1.2.1] An toàn
  getSafety: () => ipcRenderer.invoke('safety:get'),
  setSafety: (v) => {
    const out = {};
    for (const k of ['fastOn', 'dayOn', 'varyOn', 'extractOn']) if (v && k in v) out[k] = !!v[k];
    for (const k of ['fastCount', 'fastMinutes', 'fastRest', 'dayCount', 'dayRest']) if (v && k in v) out[k] = Number(v[k]);
    return ipcRenderer.invoke('safety:set', out);
  },
  onToast: (cb) => ipcRenderer.on('ui:toast', (_e, t) => cb(t && typeof t === 'object' ? t : {})),
});
