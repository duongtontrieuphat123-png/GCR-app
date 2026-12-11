# SPEC – Tổng hợp tin nhắn GCR (Electron, Windows)

## 1. Mục tiêu
App desktop cho Windows, gom bản web chính thức của nhiều nền tảng vào một cửa sổ để **trả lời tin nhắn và bình luận**, có **gắn nhãn khách hàng thủ công**.
Mỗi nền tảng là **tab riêng** hiển thị trang web gốc. Không dùng API, không trộn dữ liệu giữa các nền tảng, chi phí 0đ.
Kiến trúc phải **chừa sẵn chỗ** để sau này nối với một AI chạy trên máy (local AI). AI này sẽ đọc tin nhắn của khách đã chốt đơn rồi soạn đơn trên KiotViet.
App chỉ hiển thị và đọc. Không tự động gửi tin, không tự trả lời bình luận, chưa có AI, không máy chủ.

## 2. Môi trường
- Máy code: Windows. Máy dùng hằng ngày (máy tiệm): Windows.
- Người dùng CHƯA TỪNG dùng dòng lệnh, nên phải có các file `.bat` để bấm đúp (mục 10).
- Đầu ra: file cài đặt `.exe` (NSIS).

## 3. Định danh app
- `productName`: **Tổng hợp tin nhắn GCR**. `name`: `tong-hop-tin-nhan-gcr`. `appId`: `vn.gcr.tonghoptinnhan`.
- Tên file cài đặt: `Tong-hop-tin-nhan-GCR-Setup-${version}.exe`.
- Icon: tạm dùng icon chữ "GCR" tự tạo, có thể thay `build/icon.ico` sau.
- Phiên bản bắt đầu từ `1.0.0`, hiện số phiên bản trong menu khay hệ thống.

## 4. Công nghệ và cấu trúc
- Electron bản stable mới nhất, JavaScript thuần, KHÔNG framework, KHÔNG TypeScript.
- Chỉ dùng 2 gói npm: `electron`, `electron-builder`.
- Giao diện: HTML/CSS/JS thuần, theme **luôn sáng**.
- Mỗi **tab** là một `WebContentsView`. **Các tab của cùng một tài khoản dùng chung một session** `persist:acc_<accountId>` (xem mục 5).
- User agent giống Chrome bản mới trên Windows.
- Cấu trúc thư mục, tách rõ để mở rộng về sau:
```
main.js              // khởi động, cửa sổ, khay, IPC
src/accounts.js      // quản lý tài khoản, session, tab và view
src/store.js         // MỌI thao tác đọc/ghi dữ liệu đi qua đây
src/labels.js        // nhãn + quy tắc tự đổi nhãn
src/adapters/        // mỗi nền tảng 1 file: instagram.js, tiktok.js, zalo.js, threads.js, generic.js
preload/channel.js   // preload cho trang của nền tảng (tối thiểu)
preload/ui.js        // preload cho giao diện app
ui/index.html, ui/renderer.js, ui/customers.html
```

## 5. Tài khoản, phiên đăng nhập và tab
### 5.1 Nguyên tắc: mỗi tài khoản một phiên đăng nhập
- Đơn vị gốc là **tài khoản** (ví dụ "Instagram của tiệm", "Zalo – Tiệm", "Zalo – Cá nhân").
- **Mỗi tài khoản có đúng 1 session** (`persist:acc_<accountId>`). Mọi tab của tài khoản đó (Tin nhắn, Bình luận) dùng chung session này:
  - Đăng nhập một lần là dùng được cho cả tab Tin nhắn lẫn tab Bình luận.
  - Nền tảng chỉ thấy một thiết bị.
  - "Đăng xuất" một tài khoản thì mọi tab của tài khoản đó cùng đăng xuất.
- Hai tài khoản khác nhau, dù cùng nền tảng, luôn có hai session riêng.

### 5.2 Dữ liệu tài khoản (`accounts.json`)
- Mỗi tài khoản gồm: `id` (tự sinh), `name`, `platform`, `messagesUrl`, `commentsUrl` (có thể để trống), `order`.
- Lần chạy đầu thì tạo từ danh sách mặc định. URL bình luận là ứng viên, **cần kiểm tra lại khi code**. Nếu nền tảng không có trang riêng thì mở trang chủ, người dùng tự bấm vào biểu tượng thông báo.

| platform | Tên | messagesUrl | commentsUrl (ứng viên) |
|---|---|---|---|
| instagram | Instagram | https://www.instagram.com/direct/inbox/ | trang Thông báo của Instagram |
| tiktok | TikTok | https://www.tiktok.com/messages | trang Hoạt động/Thông báo của TikTok |
| zalo | Zalo | https://chat.zalo.me | (trống: Zalo không có bình luận) |
| threads | Threads | https://www.threads.com/ | trang Hoạt động của Threads |

### 5.3 Hai chế độ xem: Tin nhắn | Bình luận
- Đầu thanh bên có công tắc **[ Tin nhắn | Bình luận ]**, mỗi bên hiện tổng số chưa đọc.
- Chế độ **Tin nhắn**: mỗi tài khoản mở `messagesUrl`.
- Chế độ **Bình luận**: mỗi tài khoản mở `commentsUrl`. Tài khoản nào không có `commentsUrl` (như Zalo) thì hiện mờ, ghi "Không có bình luận", không bấm được.
- Mỗi tài khoản ở mỗi chế độ là một `WebContentsView` riêng. View được tạo khi mở lần đầu và giữ lại, nên đổi qua lại không phải tải lại trang.

## 6. Tính năng – Bản 1A (khung app)
1. **Thanh tài khoản bên trái:** favicon + tên + số chưa đọc của chế độ đang xem. **Kéo thả** để đổi thứ tự.
2. **Công tắc Tin nhắn | Bình luận** như mục 5.3.
3. **Nút "Thêm tài khoản":** chọn nền tảng (Instagram / TikTok / Zalo / Threads / Khác, chọn nền tảng thì tự điền URL), nhập Tên. Với "Khác" thì URL tin nhắn bắt buộc, URL bình luận không bắt buộc, chỉ chấp nhận `https://`.
4. **Menu chuột phải trên tài khoản:** Đổi tên · Tải lại · Đăng xuất (xoá dữ liệu session của tài khoản, cả 2 tab, có hỏi xác nhận) · Xoá tài khoản (có hỏi xác nhận, xoá luôn session).
5. **Ghi nhớ đăng nhập** cho từng tài khoản.
6. **Đếm chưa đọc** (mức cố gắng tốt nhất), tính riêng cho từng tab:
   - Đọc dạng `(3) ...` trong tiêu đề trang.
   - Tab nào có thông báo thì hiện chấm đỏ.
   - Tổng số hiện trên taskbar overlay và tooltip của khay.
7. **Thông báo Windows** có âm thanh, hiện nội dung, tiêu đề dạng `[Tên tài khoản] ...`. Bấm vào thì nhảy đúng tài khoản, đúng chế độ.
8. **Tự tải lại khi treo:** gặp `render-process-gone` hoặc `unresponsive` (sau 30 giây) thì tải lại. Gặp `did-fail-load` thì thử lại sau 30 giây, tối đa 10 lần.
9. **Khay hệ thống:** bấm X thì thu xuống khay. Menu khay: Mở · Tự chạy khi bật máy (mặc định bật) · Phiên bản · Thoát.
10. **Khởi động:** hiện cửa sổ luôn, mở ở chế độ Tin nhắn. Chỉ cho chạy một bản app cùng lúc.
11. **Link ngoài** mở bằng trình duyệt mặc định (chỉ http/https). Link nội bộ của cùng nền tảng (ví dụ bấm thông báo bình luận để mở bài đăng) thì mở ngay trong tab đó.

## 7. Tính năng – Bản 1B (nhãn khách hàng)
### 7.1 Nhận biết khách đang chat
- Mỗi adapter có hàm `getCurrentConversation()` trả về `{ key, name }` hoặc `null`.
  - `key`: ưu tiên mã hội thoại lấy từ URL (ví dụ Instagram `/direct/t/<id>`). Nếu không có thì dùng tên khách đã chuẩn hoá.
  - `name`: đọc từ phần đầu khung chat (mức cố gắng tốt nhất). `generic.js` trả về `null`.
- Chỉ áp dụng ở chế độ **Tin nhắn**. Nhãn cho người bình luận để làm sau.
- App gọi hàm này khi URL hoặc tiêu đề thay đổi, và kiểm tra lại mỗi 2 giây khi tab đang mở.
- **Tự đọc tên rồi cho sửa tay:** đọc sai hoặc không đọc được thì người dùng bấm "Sửa" để nhập tên (và SĐT nếu muốn). Tên sửa tay được ưu tiên cho các lần sau.
- Định danh khách = `accountId + key`. Cùng một người ở 2 tài khoản là 2 khách riêng (chưa gộp).

### 7.2 Khung khách hàng (bên phải, thu gọn được)
- Hiện: tên tài khoản, tên khách đang chat (có nút Sửa), nhãn hiện tại, ngày gắn nhãn.
- Nếu nhãn là "Khách đã chốt đơn" thì hiện thêm "còn N ngày nữa chuyển sang Khách cũ".
- Các nút nhãn để bấm. **Mỗi khách chỉ 1 nhãn**, chọn nhãn mới thì thay nhãn cũ. Có nút "Bỏ nhãn".
- Không nhận ra khách thì hiện: "Chưa nhận ra khách – bấm để nhập tên".

### 7.3 Màn hình "Danh sách khách"
- Mở bằng nút ở đầu thanh bên.
- Bảng gồm: Tên · SĐT · Tài khoản · Nhãn · Ngày gắn · Ngày tự đổi (nếu có).
- Có ô tìm kiếm và bộ lọc theo nhãn.
- Bấm vào khách thì chuyển sang tài khoản đó (chế độ Tin nhắn) và hiện tên khách trong khung khách hàng.
- Có mục **Quản lý nhãn**: thêm, đổi tên, đổi màu, xoá.

### 7.4 Nhãn mặc định và quy tắc tự đổi
- Nhãn mặc định, mỗi nhãn có màu: **Khách đã chốt đơn** · **Khách cũ** · **Bom hàng / cần lưu ý** · **Khách sửa giày / bảo hành**.
- Quy tắc lưu trong `labels.json`: `{ "from": "Khách đã chốt đơn", "to": "Khách cũ", "days": 7 }`.
- Đủ 7 ngày **tính từ lúc gắn** thì tự đổi. App kiểm tra khi khởi động và mỗi 1 giờ một lần.
- Mỗi lần đổi nhãn, kể cả tự đổi, đều ghi vào nhật ký sự kiện.

## 8. Dữ liệu và chỗ chừa cho AI
- Mọi dữ liệu nằm trong `userData/data/` và chỉ được đọc/ghi qua `src/store.js`. Mỗi file ghi xong phải lưu bản dự phòng `.bak`.
  - `accounts.json`: như mục 5.2.
  - `customers.json`: `id, accountId, key, name, phone, nameEditedByUser, label, labelSetAt, createdAt, updatedAt`.
  - `events.jsonl`: nhật ký chỉ ghi thêm, mỗi dòng một sự kiện, ví dụ `{ ts, type: "label_changed", customerId, from, to, by: "user"|"auto" }`.
- **Chỗ chừa cho sau này** (KHÔNG làm ở bản 1, chỉ cần cấu trúc không cản trở):
  - Mỗi adapter có sẵn hàm `getVisibleMessages()` để trống (trả về `[]`).
  - `store.js` viết sao cho sau này đổi sang SQLite chỉ phải sửa file đó.
  - Dành sẵn chỗ (chưa bật) cho một **API cục bộ** để chương trình AI trên cùng máy đọc dữ liệu.
- AI về sau dựa vào `events.jsonl` (sự kiện "gắn nhãn chốt đơn") để biết khách nào cần lên đơn, chứ không dựa vào nhãn hiện tại, vì sau 7 ngày nhãn đã tự đổi.

## 9. Bảo mật (bắt buộc)
- Mọi view: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.
- Preload của trang nền tảng chỉ chuyển ra: số chưa đọc, dữ liệu thông báo, kết quả `getCurrentConversation()`. Không đưa API Node nào cho trang web.
- Từ chối mọi quyền, chỉ cho phép `notifications`. Kiểm tra URL trước khi gọi `shell.openExternal`.
- Không gửi dữ liệu ra ngoài. Dữ liệu khách hàng chỉ nằm trên máy.
- API cục bộ về sau (khi bật): chỉ lắng nghe `127.0.0.1`, bắt buộc có token, mặc định TẮT, chỉ cho đọc.
- Ghi chú: người dùng đã chọn KHÔNG có mã PIN và cho hiện nội dung trong thông báo, chấp nhận rủi ro ở máy dùng chung.

## 10. File `.bat` cho người không biết dòng lệnh
- `1-cai-dat.bat` (`npm install`), `2-chay-thu.bat` (`npm start`), `3-dong-goi.bat` (`npm run dist`, ra file `.exe` trong `dist`).
- Mỗi file in thông báo tiếng Việt và có `pause` để đọc lỗi.
- Kèm `HUONG-DAN.md` ngắn: cài Node.js LTS → chạy 3 file `.bat` → cài lên máy tiệm → cách cập nhật → cách sao lưu thư mục dữ liệu.

## 11. Cập nhật
- Cập nhật thủ công: tải file `.exe` mới ở GitHub Releases (mục 16) rồi cài đè lên bản cũ.
- Bắt buộc giữ nguyên `userData` (tài khoản, đăng nhập, khách, nhãn) khi cài đè hoặc gỡ cài đặt: `deleteAppDataOnUninstall: false`.
- Tăng `version` trước mỗi lần đóng gói.

## 12. Lưu ý đã biết
- Zalo chỉ cho một phiên trên máy tính cho mỗi tài khoản: mở nick nào trong app thì Zalo PC của nick đó có thể bị đăng xuất.
- SmartScreen sẽ cảnh báo khi cài lần đầu: bấm "More info → Run anyway".
- Giao diện các trang có thể đổi, làm phần đếm chưa đọc hoặc phần đọc tên khách bị sai. Khi đó chỉ cần sửa file adapter tương ứng, phần chat vẫn chạy bình thường.
- Đã chọn cách **tab riêng từng nền tảng**, không làm "danh sách chung" trộn bình luận, vì cách đó cần API và tài khoản doanh nghiệp.

## 13. Lộ trình
- **1A:** khung app, tài khoản dùng chung session, công tắc Tin nhắn | Bình luận (mục 5–6).
- **1B:** nhãn khách hàng (mục 7–8).
- **2:** thanh công cụ dưới khung trang web, gồm:
  - **Tin nhắn mẫu:** các nút như Lời chào, Bảng size, Phí ship, STK chuyển khoản, Bảo hành. Bấm vào thì dán vào ô chat, hoặc ô trả lời bình luận ở chế độ Bình luận. KHÔNG tự gửi.
  - **Gửi ảnh từ máy** (chỉ ở chế độ Tin nhắn): nút "Chọn ảnh từ máy" mở hộp chọn file (chọn được nhiều ảnh), hoặc kéo thả ảnh vào. Ảnh được dán vào ô chat. KHÔNG tự gửi.
  - **Ảnh mẫu** (chỉ ở chế độ Tin nhắn): kho ảnh lưu trong `userData/data/images/`, thêm bằng nút "Thêm ảnh mẫu". Bấm vào ảnh thì chép vào clipboard rồi dán vào ô chat (giả lập Ctrl+V). KHÔNG tự gửi.
  - Nếu kênh không nhận dán tự động thì báo "Đã chép, hãy bấm Ctrl+V".
  - **Chế độ chỉnh sửa:** nút "Chỉnh sửa" ở mỗi nhóm. Khi bật, tin nhắn mẫu có ✎ sửa và ✕ xoá, ảnh mẫu có ✕ xoá và ✎ đổi tên, kéo để đổi thứ tự, bấm "Xong" để thoát. Hộp thoại sửa tin nhắn mẫu gồm Tên nút, Nội dung, các nút Lưu, Huỷ, Xoá mẫu này. Xoá luôn hỏi xác nhận.
  - Màn hình tổng quan chưa đọc.
- **3:** lưu tin nhắn của hội thoại đang mở (chỉ đọc), có nút "Lưu hội thoại". Gắn nhãn cho người bình luận (tuỳ chọn).
- **4:** chương trình AI chạy trên máy, tách riêng khỏi app. Đọc dữ liệu qua API cục bộ → soạn **đơn nháp** → người dùng xác nhận → tạo đơn trên KiotViet qua API. KHÔNG tự tạo đơn khi chưa có người xác nhận.

## 14. Cách làm việc với Claude (tiết kiệm token)
- Mỗi giai đoạn làm trong **một cuộc trò chuyện mới**. Claude gắn repo (mục 16), đọc `docs/SPEC.md` và chỉ làm đúng giai đoạn được yêu cầu.
- Làm **1A trước**. Chạy ổn rồi mới làm **1B**.
- Claude viết code, commit và push thẳng lên nhánh `main`. Giải thích ngắn, chỉ nói người dùng cần bấm gì.
- Claude làm việc trên Linux nên không tự chạy thử được app Windows. Người dùng Pull về máy để chạy thử rồi báo lỗi.
- Khi sửa lỗi: chỉ sửa những file liên quan. Mỗi lần sửa xong một việc là một commit có mô tả rõ ràng.

## 16. GitHub
### 16.1 Repo
- Repo: `duongtontrieuphat123-png/GCR-app`, nhánh `main`, chế độ **Public** (người dùng đã chọn): ai cũng xem được code, SPEC và Issues.
- SPEC nằm ở `docs/SPEC.md`. Đây là nguồn chính, mọi thay đổi yêu cầu đều sửa ở đây.

### 16.2 Không bao giờ đưa lên repo (bắt buộc, vì repo là Public)
- Dữ liệu của app (`userData`): tài khoản, đăng nhập, khách hàng, nhãn, ảnh mẫu.
- Khoá API, mật khẩu, token, file `.env`.
- Ảnh chụp màn hình có tên, SĐT hay tin nhắn của khách, kể cả trong Issues.
- `.gitignore` phải có sẵn từ bản 1A, gồm ít nhất: `node_modules/`, `dist/`, `out/`, `.env`, `.env.*`, `*.log`, mọi thư mục dữ liệu.

### 16.3 Ai làm gì
- **Claude:** viết code, commit, push lên `main`, tạo tag phát hành.
- **Người dùng:** dùng GitHub Desktop, chỉ bấm **Fetch origin → Pull** để lấy code về `D:\GCR-app`, rồi chạy file `.bat` để thử. Người dùng KHÔNG sửa code trên máy, để tránh xung đột.

### 16.4 Build và phát hành tự động (GitHub Actions)
- Bản 1A tạo workflow `.github/workflows/release.yml`:
  - Chạy khi push tag dạng `v*` (ví dụ `v1.0.0`), trên `windows-latest`.
  - `npm ci` → `electron-builder --win nsis` → tạo GitHub Release đúng tên tag, đính kèm file `.exe`.
  - Dùng `GITHUB_TOKEN` có sẵn, không cần khoá bí mật nào khác.
- Phát hành: người dùng nói "Phát hành vX.Y.Z" → Claude cập nhật `version` trong `package.json` cho khớp, commit, tạo tag `vX.Y.Z`, push.
- Máy tiệm tải `.exe` ở mục Releases của repo rồi cài đè.

### 16.5 Đặt số phiên bản
- Sửa lỗi: tăng số cuối, ví dụ `1.0.0` → `1.0.1`.
- Thêm tính năng: tăng số giữa, ví dụ `1.0.1` → `1.1.0`.
- Mốc dự kiến: 1A = `v1.0.0`, 1B = `v1.1.0`, giai đoạn 2 = `v1.2.0` và `v1.3.0`, giai đoạn 3 = `v1.4.0`.

### 16.6 Hướng dẫn cho người dùng (đưa vào `HUONG-DAN.md`)
- Lấy code mới: GitHub Desktop → Fetch origin → Pull.
- Chạy thử: `1-cai-dat.bat` (khi có thay đổi thư viện), `2-chay-thu.bat`.
- Cài bản mới: vào Releases của repo, tải file `.exe` mới nhất, cài đè.
- Bản mới bị lỗi: tải `.exe` của bản trước ở Releases về cài lại, rồi báo Claude "quay lại bản trước".
- GitHub Desktop báo xung đột: bấm Discard changes rồi Pull lại.

## 15. Ý tưởng để sau
- (ghi thêm ở đây khi nghĩ ra)
