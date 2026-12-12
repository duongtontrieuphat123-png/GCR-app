# SPEC – Tổng hợp tin nhắn GCR (Electron, Windows)

> Đây là nguồn chính của yêu cầu (mục 16.1). Mọi thay đổi yêu cầu đều sửa ở file này.
> Cập nhật lần cuối: 12/12/2026 – phiên bản app **1.2.1** (xong 1A, 1B, phần lớn Bản 2, An toàn tài khoản).

## 0. Trạng thái hiện tại

| Giai đoạn | Nội dung | Trạng thái | Phiên bản |
|---|---|---|---|
| 1A | Khung app, tài khoản, Tin nhắn \| Bình luận, chỉ hiện phần tin nhắn/bình luận | ✅ Xong | 1.0.0 → 1.0.4 |
| 1B | Nhãn khách hàng, khung Khách hàng, Danh sách khách, tự điền Tên/SĐT/Địa chỉ | ✅ Xong | 1.1.0 → 1.1.2 |
| 2 | Tin nhắn mẫu, ảnh mẫu, gửi ảnh từ máy, chế độ chỉnh sửa | ✅ Xong | 1.2.0 |
| – | An toàn tài khoản: nhắc nghỉ khi mở chat từ bình luận, tự đổi câu chữ tin mẫu, công tắc tự điền | ✅ Xong | 1.2.1 |
| 2 | Màn hình tổng quan chưa đọc | ⏳ Chưa làm | (1.3.0) |
| 3 | Lưu hội thoại, nhãn cho người bình luận | ⏳ Chưa làm | (1.4.0) |
| 4 | AI trên máy → đơn nháp KiotViet | ⏳ Chưa làm | – |

Những gì đã chạy thử: Claude chạy app thật (Electron 45) trên trang Instagram/TikTok/Zalo **giả lập** trong máy Linux. Trên trang thật, người dùng đã xác nhận phần Tin nhắn, Bình luận, nút Nhắn tin và nhãn chạy được. Các phần đọc trang (ẩn menu, đọc tên/SĐT/địa chỉ, dán ảnh) là mức cố gắng tốt nhất và có thể phải chỉnh adapter khi nền tảng đổi giao diện.

## 1. Mục tiêu
App desktop cho Windows, gom bản web chính thức của nhiều nền tảng vào một cửa sổ để **trả lời tin nhắn và bình luận**, có **gắn nhãn khách hàng**.
Mỗi nền tảng là **tab riêng** hiển thị trang web gốc, nhưng app **chỉ để lại phần tin nhắn / bình luận** (ẩn menu, bảng tin…). Không dùng API, không trộn dữ liệu giữa các nền tảng, chi phí 0đ.
Kiến trúc **chừa sẵn chỗ** để sau này nối với một AI chạy trên máy (local AI) đọc khách đã chốt đơn rồi soạn đơn trên KiotViet.
App **không bao giờ tự gửi tin, không tự trả lời bình luận, không tự gắn nhãn**. Không máy chủ.

## 2. Môi trường
- Máy code: Windows, thư mục `C:\GCR-app\GCR-app` (bản sao của repo, mục 16). Máy dùng hằng ngày (máy tiệm): Windows.
- Người dùng CHƯA TỪNG dùng dòng lệnh, nên có các file `.bat` để bấm đúp (mục 10).
- Đầu ra: file cài đặt `.exe` (NSIS).

## 3. Định danh app
- `productName`: **Tổng hợp tin nhắn GCR**. `name`: `tong-hop-tin-nhan-gcr`. `appId`: `vn.gcr.tonghoptinnhan`.
- Tên file cài đặt: `Tong-hop-tin-nhan-GCR-Setup-${version}.exe`.
- Icon: chữ "GCR" trên nền xanh (`build/icon.ico`, `ui/icon.png`, `ui/tray.png`), thay được sau.
- Số phiên bản hiện trong menu khay hệ thống.
- Thư mục dữ liệu cố định, không dấu: `%APPDATA%\TongHopTinNhanGCR` (đặt bằng `app.setPath('userData', …)`).

## 4. Công nghệ và cấu trúc
- Electron bản stable mới nhất (hiện **45.x**), JavaScript thuần, KHÔNG framework, KHÔNG TypeScript.
- Chỉ dùng 2 gói npm: `electron`, `electron-builder`.
- Giao diện: HTML/CSS/JS thuần, theme **luôn sáng**.
- Mỗi **tab** là một `WebContentsView`. **Các tab của cùng một tài khoản dùng chung một session** `persist:acc_<accountId>` (mục 5).
- User agent giống Chrome bản mới trên Windows (lấy số phiên bản Chromium của Electron).
- Lưu ý Electron 45: `clipboard` là API bất đồng bộ, ghi ảnh bằng `clipboard.write([ClipboardItem])` (không còn `writeImage`).
- Code nằm trong thư mục `tong-hop-tin-nhan-gcr/` của repo:
```
main.js                 // khởi động, cửa sổ, khay, IPC, cửa sổ Danh sách khách
src/accounts.js         // tài khoản, session, tab/view, bố cục, chặn điều hướng, đọc khách đang chat
src/store.js            // MỌI thao tác đọc/ghi dữ liệu đi qua đây
src/labels.js           // nhãn + quy tắc tự đổi nhãn
src/customers.js        // khách hàng, gắn nhãn, tự điền, nhật ký sự kiện
src/extract.js          // tách Tên / SĐT / Địa chỉ từ tin nhắn của khách
src/templates.js        // tin nhắn mẫu + ảnh mẫu
src/paste.js            // dán chữ/ảnh vào ô chat (không bao giờ gửi)
src/adapters/           // mỗi nền tảng 1 file: instagram.js, tiktok.js, zalo.js, threads.js, generic.js
preload/channel.js      // preload cho trang của nền tảng (chỉ chuyển thông báo)
preload/ui.js           // preload cho giao diện app (dùng chung cho cửa sổ chính và Danh sách khách)
ui/index.html, ui/renderer.js     // cửa sổ chính: thanh bên, khung Khách hàng, thanh mẫu
ui/customers.html, ui/customers.js // cửa sổ Danh sách khách + Quản lý nhãn
```
- Script chạy trong trang web (ẩn phần thừa, đọc tên khách, đọc tin nhắn, dán) chạy trong **thế giới riêng** (`executeJavaScriptInIsolatedWorld`), trang web không thấy được. Mỗi việc một world: 1001 dọn giao diện, 1002 đọc khách đang chat, 1003 đọc tin nhắn, 1004 dán.

## 5. Tài khoản, phiên đăng nhập và tab
### 5.1 Nguyên tắc: mỗi tài khoản một phiên đăng nhập
- Đơn vị gốc là **tài khoản** (ví dụ "Instagram của tiệm", "Zalo – Tiệm", "Zalo – Cá nhân").
- **Mỗi tài khoản có đúng 1 session** (`persist:acc_<accountId>`). Mọi tab của tài khoản đó (Tin nhắn, Bình luận) dùng chung session này: đăng nhập một lần dùng cho cả hai tab, nền tảng chỉ thấy một thiết bị, "Đăng xuất" thì cả hai tab cùng đăng xuất.
- Hai tài khoản khác nhau, dù cùng nền tảng, luôn có hai session riêng.
- Xoá tài khoản: xoá session, thư mục `Partitions/acc_<id>` được dọn ở lần mở app sau.

### 5.2 Dữ liệu tài khoản (`accounts.json`)
- Mỗi tài khoản gồm: `id` (tự sinh), `name`, `platform`, `messagesUrl`, `commentsUrl` (có thể để trống), `order`.
- Lần chạy đầu tạo từ danh sách mặc định:

| platform | Tên | messagesUrl | commentsUrl |
|---|---|---|---|
| instagram | Instagram | https://www.instagram.com/direct/inbox/ | https://www.instagram.com/ (app tự mở bảng Thông báo) |
| tiktok | TikTok | https://www.tiktok.com/messages | https://www.tiktok.com/tiktokstudio/comment (TikTok Studio, dùng được cho tài khoản cá nhân từ 18 tuổi) |
| zalo | Zalo | https://chat.zalo.me | (trống: Zalo không có bình luận) |
| threads | Threads | https://www.threads.com/ (app tự tìm link Tin nhắn rồi nhớ lại) | https://www.threads.com/activity |

### 5.3 Hai chế độ xem: Tin nhắn | Bình luận
- Đầu thanh bên có công tắc **[ Tin nhắn | Bình luận ]**, mỗi bên hiện tổng số chưa đọc.
- Tài khoản không có `commentsUrl` (như Zalo) thì ở chế độ Bình luận hiện mờ, ghi "Không có bình luận".
- Mỗi tài khoản ở mỗi chế độ là một `WebContentsView` riêng, tạo khi mở lần đầu và giữ lại. Tab Tin nhắn của mọi tài khoản được mở sẵn khi khởi động (để đếm chưa đọc và nhận thông báo); tab Bình luận chỉ tạo khi mở lần đầu.

### 5.4 Chỉ hiện phần tin nhắn / bình luận (cấu hình trong adapter: `messagesOnly`, `commentsOnly`)
- **Chế độ Tin nhắn:** ẩn thanh menu (bên trái, hoặc dưới cùng khi khung hẹp), dòng Ghi chú của Instagram, menu bên trái của TikTok. Chỉ cho ở lại các đường dẫn tin nhắn + đăng nhập. Lỡ về Trang chủ/Khám phá/For You → tự quay lại hộp thư. Bấm trang cá nhân/bài đăng trong chat → mở bằng trình duyệt.
- **Chế độ Bình luận:**
  - Instagram: tự bấm trái tim Thông báo, chỉ giữ bảng thông báo, **tự chọn nút lọc "Comments"** của Instagram (không hiện lượt thích/theo dõi). Bấm 1 bình luận → mở bài đăng (ẩn menu, ẩn "Thêm bài viết") + nút xanh **"← Danh sách bình luận"**.
  - TikTok: trang Bình luận của TikTok Studio, ẩn thanh "TikTok Studio" trên cùng và menu Studio.
  - Threads: trang Hoạt động, ẩn menu, nút "← Hoạt động".
- Cách ẩn: script đánh dấu phần tử bằng thuộc tính `data-gcr-*`, CSS do app chèn (`insertCSS`) ẩn đi và bỏ khoảng trống. Không chạy khi khung chưa có kích thước thật (< 320×300).
- **Nút "💬 Nhắn tin"** cạnh tên người bình luận (Instagram, TikTok): bấm → chuyển sang tab Tin nhắn của đúng tài khoản → mở trang cá nhân người đó → tự bấm **Message**; không có nút Message thì bấm **"…" → Send message**. Chỉ mở khung chat, không gửi gì. (Trang báo về app bằng đường dẫn `/__gcr_dm__/<tên>`, app chặn lại và xử lý.)

## 6. Tính năng – Bản 1A (khung app) – ✅ xong
1. **Thanh tài khoản bên trái:** favicon + tên + số chưa đọc của chế độ đang xem. **Kéo thả** để đổi thứ tự.
2. **Công tắc Tin nhắn | Bình luận** như mục 5.3, nội dung như mục 5.4.
3. **Nút "Thêm tài khoản":** chọn nền tảng (Instagram / TikTok / Zalo / Threads / Khác, tự điền URL), nhập Tên. Với "Khác" thì URL tin nhắn bắt buộc, URL bình luận không bắt buộc, chỉ chấp nhận `https://`.
4. **Menu chuột phải trên tài khoản:** Đổi tên · Tải lại · Đăng xuất (có hỏi) · Xoá tài khoản (có hỏi).
5. **Ghi nhớ đăng nhập** cho từng tài khoản.
6. **Đếm chưa đọc** (mức cố gắng tốt nhất), riêng từng tab: đọc dạng `(3) ...` trong tiêu đề trang; số giảm phải giữ 3 giây mới tính (chống nhấp nháy); chấm đỏ khi tab bên kia có thông báo; tổng số hiện trên taskbar overlay và tooltip khay.
7. **Thông báo Windows** có âm thanh, tiêu đề `[Tên tài khoản] ...`. Bấm vào thì nhảy đúng tài khoản, đúng chế độ và gọi `onclick` của trang.
8. **Tự tải lại khi treo:** `render-process-gone` → tải lại; `unresponsive` quá 30 giây → tải lại; `did-fail-load` → thử lại sau 30 giây, tối đa 10 lần.
9. **Khay hệ thống:** bấm X thu xuống khay (lần đầu có báo). Menu khay: Mở · Tự chạy khi bật máy (mặc định bật, **chỉ ở bản đã cài**) · Phiên bản · Thoát.
10. **Khởi động:** hiện cửa sổ, mở ở chế độ Tin nhắn. Chỉ cho chạy một bản app cùng lúc.
11. **Link ngoài** mở bằng trình duyệt mặc định (chỉ http/https). Cửa sổ đăng nhập Google/Facebook/Apple được mở dạng cửa sổ phụ.
12. Trong trang: chuột phải có Cắt/Chép/Dán/Mở link; F5/Ctrl+R tải lại; Ctrl +/−/0 phóng to/thu nhỏ.

## 7. Tính năng – Bản 1B (khách hàng & nhãn) – ✅ xong
### 7.1 Nhận biết khách đang chat
- Mỗi adapter có `getCurrentConversation(webContents)` trả về `{ key, name }` hoặc `null`.
  - `key`: `id:<mã hội thoại trong URL>` (Instagram `/direct/t/<id>`, bắt buộc có) > `u:<tên đăng nhập>` (TikTok) > `n:<tên đã chuẩn hoá>` (Zalo). `generic.js` trả về `null`.
  - `name`: dòng chữ to/đậm nhất ở đầu khung chat (khung chat = phần bên phải ô nhập tin).
- Chỉ ở chế độ **Tin nhắn**. App gọi khi URL hoặc tiêu đề đổi, và kiểm tra lại mỗi 2 giây khi tab đang mở.
- Định danh khách = `accountId + key`. Cùng một người ở 2 tài khoản là 2 khách riêng (chưa gộp). Zalo nhận khách theo tên: hai khách Zalo trùng tên bị coi là một.
- Bản ghi khách chỉ được tạo khi: người dùng gắn nhãn / sửa thông tin, hoặc app tự tìm thấy SĐT/địa chỉ (7.5).

### 7.2 Khung Khách hàng (bên phải, thu gọn được, chỉ ở chế độ Tin nhắn)
- Hiện: Tài khoản, **Tên** (nút Sửa), **SĐT**, **Địa chỉ**, Nhãn, Ngày gắn. Nhãn "Khách đã chốt đơn" thì thêm "Còn N ngày nữa chuyển sang Khách cũ".
- Ô do app tự điền có dấu 🟡 và hộp "App tự điền từ tin nhắn – kiểm tra lại" với nút **✓ Đúng rồi** / **Sửa**.
- Các nút nhãn. **Mỗi khách chỉ 1 nhãn**, chọn nhãn mới thì thay nhãn cũ. Nút "Bỏ nhãn".
- Không nhận ra khách → "Chưa nhận ra khách – bấm để nhập tên" (nhập Tên, SĐT, Địa chỉ).
- Hộp thoại Sửa: Tên, SĐT, Địa chỉ. Lưu = coi như đã xác nhận.

### 7.3 Màn hình "Danh sách khách" (cửa sổ riêng)
- Mở bằng nút **👥 Danh sách khách** ở đầu thanh bên.
- **Chỉ hiện khách đã có nhãn.** Khách chưa có nhãn / bị bỏ nhãn tự ẩn (thông tin vẫn giữ trong máy).
- Bảng: Tên · SĐT · Địa chỉ · Tài khoản · Nhãn · Ngày gắn · nút **💬 Mở chat**. (Đã bỏ cột "Ngày tự đổi": việc tự đổi là tự động, không cần hiện.)
- **Sửa trực tiếp** Tên / SĐT / Địa chỉ trong bảng (lưu khi rời ô hoặc Enter, Esc huỷ). Đổi nhãn bằng ô chọn nhãn.
- Ô tìm kiếm (tên, SĐT, địa chỉ, tài khoản, nhãn – không phân biệt dấu) và bộ lọc theo nhãn.
- **💬 Mở chat:** chuyển sang tài khoản đó (Tin nhắn), mở thẳng hội thoại nếu nền tảng có đường dẫn riêng (Instagram), và hiện khách trong khung Khách hàng.
- **🏷️ Quản lý nhãn:** thêm, đổi tên, đổi màu, xoá (có hỏi; khách đang mang nhãn đó bị bỏ nhãn, có ghi nhật ký).

### 7.4 Nhãn mặc định và quy tắc tự đổi
- Nhãn mặc định: **Khách đã chốt đơn** · **Khách cũ** · **Bom hàng / cần lưu ý** · **Khách sửa giày / bảo hành** · **Hoàn giày** (thêm ở 1.1.0; máy đã có dữ liệu cũ được thêm 1 lần, xoá rồi thì không thêm lại).
- `labels.json`: `{ labels: [{ id, name, color }], rules: [{ from, to, days }], seeded: [...] }`. Quy tắc mặc định `{ "from": "Khách đã chốt đơn", "to": "Khách cũ", "days": 7 }` (dùng tên nhãn; đổi tên nhãn thì quy tắc đi theo).
- Đủ 7 ngày **tính từ lúc gắn** thì tự đổi. Kiểm tra khi khởi động và mỗi 1 giờ.
- Mỗi lần đổi nhãn, kể cả tự đổi, đều ghi vào `events.jsonl`.

### 7.5 Tự thu thập Tên / SĐT / Địa chỉ + nhắc chọn nhãn (người dùng đã chốt)
- Khi tab Tin nhắn đang mở một hội thoại, app đọc **các tin nhắn của khách đang hiện trên màn hình** (bong bóng sát bên trái; bong bóng bên phải là của shop, bỏ qua) qua `getVisibleMessages()` của adapter. Đợi 2,5 giây sau khi đổi hội thoại rồi mới đọc (tránh lẫn hội thoại trước).
- `src/extract.js` tách: **SĐT** di động VN (`0[35789]xxxxxxxx`, `+84…`, có dấu cách/chấm), **Địa chỉ** (dòng có số nhà / đường / phường / xã / quận / huyện / tỉnh / TP / viết tắt P., Q.; nhãn "Địa chỉ:", "dc:", "gửi về…"), **Tên người nhận** ("Tên: …", "em tên …", hoặc dòng viết hoa 2–5 chữ đi cùng SĐT/địa chỉ).
- Ô đang trống hoặc đang là giá trị tự điền chưa xác nhận → điền (🟡). Ô đã được người dùng xác nhận/sửa mà tin nhắn có giá trị khác → **không ghi đè**, chỉ hiện "💡 … mới trong tin nhắn: … [Dùng]".
- Khách vừa gửi **SĐT mới** → hiện 📌 "Khách vừa gửi SĐT – nhớ chọn nhãn cho khách", các nút nhãn nhấp nháy viền cam, khung Khách hàng tự mở nếu đang thu gọn. **App KHÔNG tự gắn nhãn.** Khách đang có nhãn (đặc biệt "Bom hàng / cần lưu ý") thì hiện cảnh báo; bấm lại đúng nhãn đang có để giữ, hoặc "Để sau".
- Không đọc chữ trong ảnh. Chỉ thấy tin đang hiện (tin cũ phải cuộn lên). Không lưu tin nhắn.

## 8. Dữ liệu và chỗ chừa cho AI
- Mọi dữ liệu nằm trong `userData/data/` (`%APPDATA%\TongHopTinNhanGCR\data`) và chỉ được đọc/ghi qua `src/store.js`. Ghi file: ghi tạm → đổi tên → chép bản dự phòng `.bak`; file hỏng thì đọc `.bak`.
  - `accounts.json`: như mục 5.2.
  - `settings.json`: `autoStartInitialized, trayHintShown, customerPanelCollapsed, toolbarCollapsed, pendingPartitionDeletes, localApi { enabled:false, port, token }`, `safety { fastOn, fastCount, fastMinutes, fastRest, dayOn, dayCount, dayRest, varyOn, extractOn }` và `safetyDay { date, counts { accountId: số lần mở chat hôm nay } }` (1.2.1).
  - `customers.json`: `id, accountId, key, name, phone, address, nameEditedByUser, nameSource ('header'|'message'|'user'), label (id nhãn), labelSetAt, auto { name, phone, address }, suggest { … }, promptLabel, seenPhone, createdAt, updatedAt`.
  - `labels.json`: mục 7.4.
  - `events.jsonl`: nhật ký chỉ ghi thêm, mỗi dòng một sự kiện: `{ ts, type: "label_changed", customerId, accountId, from, to, fromId, toId, by: "user"|"auto" }`.
  - `templates.json`: `{ texts: [{ id, name, content }] }` (Bản 2).
  - `images.json`: `[{ id, name, file }]`, ảnh nằm trong `data/images/` (Bản 2).
- **Chỗ chừa cho sau này:**
  - `store.js` viết sao cho sau này đổi sang SQLite chỉ phải sửa file đó.
  - Dành sẵn chỗ (chưa bật) cho **API cục bộ** để chương trình AI trên cùng máy đọc dữ liệu (`settings.localApi`, chú thích trong `main.js`).
- AI về sau dựa vào `events.jsonl` (sự kiện gắn nhãn "Khách đã chốt đơn" với `by: "user"`) cùng Tên/SĐT/Địa chỉ đã xác nhận để biết khách nào cần lên đơn, chứ không dựa vào nhãn hiện tại (sau 7 ngày nhãn đã tự đổi).

## 9. Bảo mật (bắt buộc)
- Mọi view: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.
- Preload của trang nền tảng chỉ chuyển ra dữ liệu thông báo. Không đưa API Node nào cho trang web.
- Các script app chạy trong trang (mục 4) chạy ở **thế giới riêng**, chỉ đọc: tên ở đầu khung chat và **chữ trong tin nhắn của khách đang hiện trên màn hình** để tìm Tên/SĐT/Địa chỉ (7.5). Không lưu tin nhắn, không gửi đi đâu. Việc duy nhất "ghi" vào trang là đánh dấu phần tử để ẩn, bấm nút lọc/Message theo yêu cầu người dùng, và dán khi người dùng bấm nút mẫu.
- Từ chối mọi quyền, chỉ cho phép `notifications`. Kiểm tra URL trước khi gọi `shell.openExternal`. IPC kiểm tra người gửi là cửa sổ của app.
- Không gửi dữ liệu ra ngoài. Dữ liệu khách hàng chỉ nằm trên máy.
- API cục bộ về sau (khi bật): chỉ lắng nghe `127.0.0.1`, bắt buộc có token, mặc định TẮT, chỉ cho đọc.
- Ghi chú: người dùng đã chọn KHÔNG có mã PIN và cho hiện nội dung trong thông báo, chấp nhận rủi ro ở máy dùng chung (ai ngồi vào máy cũng xem được Danh sách khách).

## 10. File `.bat` cho người không biết dòng lệnh
- `1-cai-dat.bat` (`npm install`), `2-chay-thu.bat` (`npm start`), `3-dong-goi.bat` (`npm run dist`, ra file `.exe` trong `dist`).
- Mỗi file in thông báo tiếng Việt và có `pause` để đọc lỗi. File `.bat` phải giữ CRLF (`.gitattributes`).
- `HUONG-DAN.md`: cài Node.js LTS → chạy 3 file `.bat` → cài lên máy tiệm → cập nhật → sao lưu → cách dùng từng phần.

## 11. Cập nhật
- Cập nhật: tải file `.exe` mới ở GitHub Releases (mục 16) rồi cài đè lên bản cũ (hoặc tự đóng gói bằng `3-dong-goi.bat`).
- Bắt buộc giữ nguyên `userData` khi cài đè hoặc gỡ cài đặt: `deleteAppDataOnUninstall: false`.
- Tăng `version` trước mỗi lần đóng gói (mục 16.5).
- Mẫu tin nhắn, ảnh mẫu, khách, nhãn lưu riêng trên từng máy; muốn mang sang máy khác thì chép thư mục `data`.

## 12. Lưu ý đã biết
- Zalo chỉ cho một phiên trên máy tính cho mỗi tài khoản: mở nick nào trong app thì Zalo PC của nick đó có thể bị đăng xuất.
- SmartScreen cảnh báo khi cài lần đầu: bấm "More info → Run anyway".
- Giao diện các trang có thể đổi, làm phần ẩn menu, đếm chưa đọc, đọc tên/SĐT/địa chỉ hoặc dán bị sai. Khi đó chỉ cần sửa file adapter (hoặc `generic.js`), phần chat vẫn chạy bình thường.
- Instagram chuyển thanh menu xuống dưới cùng khi khung hẹp – app đã xử lý (1.2.0).
- Dán ảnh: trang nào không nhận ảnh dán tự động (có thể TikTok) thì app báo "Đã chép, hãy bấm Ctrl+V".
- TikTok có thể không cho nhắn tin nếu hai bên chưa theo dõi nhau (nút Nhắn tin dừng ở trang cá nhân).
- Đã chọn cách **tab riêng từng nền tảng**, không làm "danh sách chung" trộn tin nhắn/bình luận, vì cách đó cần API và tài khoản doanh nghiệp, và dễ hỏng.

## 13. Lộ trình
- **1A ✅:** khung app, tài khoản dùng chung session, Tin nhắn | Bình luận, chỉ hiện phần tin nhắn/bình luận, nút 💬 Nhắn tin (mục 5–6).
- **1B ✅:** khách hàng & nhãn, tự thu thập Tên/SĐT/Địa chỉ, nhắc chọn nhãn, Danh sách khách sửa trực tiếp (mục 7–8).
- **2 ✅ (trừ màn hình tổng quan):** thanh công cụ dưới khung trang web (mục 13.1).
- **2 ⏳:** **Màn hình tổng quan chưa đọc**: xem nhanh tất cả tài khoản, mỗi tài khoản bao nhiêu tin nhắn / bình luận chưa đọc, bấm vào để mở.
- **3 ⏳:** lưu tin nhắn của hội thoại đang mở (chỉ đọc), có nút "Lưu hội thoại". Gắn nhãn cho người bình luận (tuỳ chọn).
- **4 ⏳:** chương trình AI chạy trên máy, tách riêng khỏi app. Đọc dữ liệu qua API cục bộ → soạn **đơn nháp** → người dùng xác nhận → tạo đơn trên KiotViet qua API. KHÔNG tự tạo đơn khi chưa có người xác nhận.

### 13.1 Bản 2 – Tin nhắn mẫu & ảnh mẫu (đã làm, người dùng đã chốt)
- Thanh nằm dưới khung trang web, **thu gọn được** (nút ▾/▴, nhớ trạng thái). Mẫu **dùng chung** cho mọi tài khoản.
- **💬 Tin nhắn mẫu:** 5 mẫu mặc định có nội dung gợi ý (Lời chào, Bảng size, Phí ship, STK chuyển khoản, Bảo hành), chỗ cần điền để `[..]`. **Không** tự chèn tên khách. Bấm → dán vào ô chat, hoặc ô trả lời bình luận đang chọn ở chế độ Bình luận.
- **📁 Chọn ảnh từ máy** (chỉ Tin nhắn): chọn nhiều ảnh, hoặc kéo thả ảnh vào thanh → dán vào ô chat lần lượt.
- **🖼 Ảnh mẫu** (chỉ Tin nhắn): kho ảnh `data/images/`, thêm bằng "+ Thêm ảnh mẫu". Bấm ảnh → chép vào clipboard rồi dán (giả lập Ctrl+V).
- Cách dán: đặt con trỏ vào ô nhập (ô đang chọn, không có thì ô nhập thấp nhất màn hình) → `webContents.paste()` → kiểm tra ô nhập có đổi không. Không chắc → "Đã chép, hãy bấm Ctrl+V". **Không bao giờ bấm Enter / Gửi.**
- **Chế độ chỉnh sửa** (mỗi nhóm một nút): tin nhắn mẫu có ✎ sửa, ✕ xoá, "+ Thêm mẫu"; ảnh mẫu có ✎ đổi tên, ✕ xoá; kéo để đổi thứ tự; "✓ Xong" để thoát. Hộp thoại sửa: Tên nút, Nội dung, Lưu, Huỷ, Xoá mẫu này. Xoá luôn hỏi xác nhận.

### 13.2 An toàn tài khoản (1.2.1, người dùng đã chốt) – `src/safety.js`, nút "🛡 An toàn" ở cuối cột trái
- Lý do: điều khoản Instagram/TikTok cấm tự động hoá; nền tảng chặn nhắn tin khi thấy nhắn dồn dập, nhắn người không theo dõi, nội dung lặp lại. Meta/TikTok **không công bố giới hạn**, các số dưới đây là mức tự chọn, sửa được.
- **Chỉ đếm** lần bấm nút 💬 Nhắn tin ở tab Bình luận (shop chủ động nhắn). Trả lời khách tự nhắn vào **không** đếm.
- **Mở nhanh:** ≥ 8 lần / 10 phút (mỗi tài khoản) → hộp thoại "Đang nhắn hơi nhanh": **Vẫn mở** / **Nghỉ 1 xíu (5 phút)**.
- **Trong ngày:** ≥ 50 lần / ngày / tài khoản (đếm theo ngày trên máy, lưu `settings.safetyDay`) → "Hôm nay nhắn nhiều rồi": **Vẫn mở** / **Nghỉ 1 xíu (1 tiếng)**.
- Bấm "Vẫn mở" thì không hỏi lại ngay: nhắc lại sau 3 lần mở (nhanh) / 10 lần mở (trong ngày).
- **Giờ nghỉ:** nút 💬 thành "Nghỉ còn m:ss" màu xám; bấm vẫn hỏi **Vẫn mở** / **Tiếp tục nghỉ**. Hết giờ: thông báo nhỏ ở cột trái (và thông báo Windows nếu app không ở trước). Giờ nghỉ chỉ nhớ trong lúc app chạy. Không bao giờ chặn cứng.
- **Tự đổi câu chữ tin mẫu** (không hiện thông báo): cùng 1 mẫu dán > 4 lần trong 30 phút → từ lần 5 đổi phần chào đầu tin (Dạ / Dạ vâng, / Dạ anh/chị ơi, / Vâng ạ,) và phần kết cuối tin (ạ / nhé / nha / nhé anh/chị / nha anh/chị / nhé ạ, kèm "", 😊, ❤️). Không đụng giá, size, `[..]`. Xưng hô lấy theo mẫu (anh/chị hoặc bạn). Mẫu có nhiều cách viết ngăn bằng dòng `---` → dùng lần lượt.
- **Công tắc "Tự điền SĐT, địa chỉ từ tin nhắn"** (mặc định bật): tắt → không chạy script đọc tin nhắn (mục 7.5), vẫn nhận ra khách đang chat theo tên/URL.
- Thông báo nhỏ (toast) chuyển lên cột trái vì ở dưới bị trang web che.

## 14. Cách làm việc với Claude
- Mỗi giai đoạn làm trong **một cuộc trò chuyện mới**. Claude gắn repo (mục 16), đọc `docs/SPEC.md` và chỉ làm đúng giai đoạn được yêu cầu. Gì chưa rõ thì hỏi trước.
- Claude viết code, chạy thử trên Linux bằng trang **giả lập** (không đăng nhập được tài khoản thật), commit và push thẳng lên `main`. Giải thích ngắn, chỉ nói người dùng cần bấm gì.
- Với thay đổi giao diện lớn: Claude chụp ảnh giao diện cho người dùng xem trước.
- Người dùng Pull về máy để chạy thử trên trang thật rồi báo lỗi (ảnh chụp **không có thông tin khách** nếu đăng lên Issues – mục 16.2).
- Khi sửa lỗi: chỉ sửa những file liên quan. Mỗi việc một commit có mô tả rõ ràng.

## 15. Ý tưởng để sau
- (ghi thêm ở đây khi nghĩ ra)

## 16. GitHub
### 16.1 Repo
- Repo: `duongtontrieuphat123-png/GCR-app`, nhánh `main`, chế độ **Public** (người dùng đã chọn): ai cũng xem được code, SPEC và Issues.
- SPEC nằm ở `docs/SPEC.md`. Code app nằm trong `tong-hop-tin-nhan-gcr/`.

### 16.2 Không bao giờ đưa lên repo (bắt buộc, vì repo là Public)
- Dữ liệu của app (`userData`): tài khoản, đăng nhập, khách hàng, nhãn, ảnh mẫu, mẫu tin nhắn đã điền STK.
- Khoá API, mật khẩu, token, file `.env`.
- Ảnh chụp màn hình có tên, SĐT hay tin nhắn của khách, kể cả trong Issues.
- Giấy tờ cá nhân để lẫn trong thư mục (ví dụ file `.docx`, `.xlsx`, `.pdf`).
- `.gitignore` ở gốc repo gồm: `node_modules/`, `dist/`, `out/`, `.env`, `.env.*`, `*.log`, thư mục dữ liệu, file văn phòng.

### 16.3 Ai làm gì
- **Claude:** viết code, commit, push lên `main`, tạo tag phát hành.
- **Người dùng:** dùng GitHub Desktop, chỉ bấm **Fetch origin → Pull** để lấy code về `C:\GCR-app\GCR-app`, rồi chạy file `.bat` trong `tong-hop-tin-nhan-gcr\` để thử. Người dùng KHÔNG sửa code trên máy, để tránh xung đột.

### 16.4 Build và phát hành tự động (GitHub Actions)
- Workflow `.github/workflows/release.yml`: chạy khi push tag dạng `v*` (ví dụ `v1.2.0`), trên `windows-latest`, trong thư mục `tong-hop-tin-nhan-gcr`: `npm ci` → `electron-builder --win nsis --publish never` → tạo GitHub Release đúng tên tag, đính kèm file `.exe`. Dùng `GITHUB_TOKEN` có sẵn.
- Phát hành: người dùng nói "Phát hành vX.Y.Z" → Claude kiểm tra `version` trong `package.json` khớp, commit, tạo tag `vX.Y.Z`, push.
- Máy tiệm tải `.exe` ở mục Releases của repo rồi cài đè.

### 16.5 Đặt số phiên bản
- Sửa lỗi: tăng số cuối (`1.2.0` → `1.2.1`). Thêm tính năng: tăng số giữa (`1.2.1` → `1.3.0`).
- Đã dùng: 1A = 1.0.0–1.0.4, 1B = 1.1.0–1.1.2, Bản 2 = 1.2.0, An toàn = 1.2.1. Dự kiến: tổng quan chưa đọc = 1.3.0, Bản 3 = 1.4.0.

### 16.6 Hướng dẫn cho người dùng (có trong `HUONG-DAN.md`)
- Lấy code mới: GitHub Desktop → Fetch origin → Pull.
- Chạy thử: `1-cai-dat.bat` (khi có thay đổi thư viện), `2-chay-thu.bat`.
- Cài bản mới: vào Releases của repo, tải file `.exe` mới nhất, cài đè.
- Bản mới bị lỗi: tải `.exe` của bản trước ở Releases về cài lại, rồi báo Claude "quay lại bản trước".
- GitHub Desktop báo xung đột: bấm Discard changes rồi Pull lại (không ảnh hưởng dữ liệu app, vì dữ liệu nằm ở `%APPDATA%`).
