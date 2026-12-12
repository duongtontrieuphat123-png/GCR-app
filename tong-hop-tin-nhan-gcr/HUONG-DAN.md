# Hướng dẫn – Tổng hợp tin nhắn GCR (Bản 1A + 1B + 2, 1.2.1)

## 0. Lấy code mới từ GitHub (GitHub Desktop)
- Mở **GitHub Desktop** → chọn repo **GCR-app** (thư mục `C:\GCR-app\GCR-app`) → bấm **Fetch origin** → **Pull origin**.
- Bạn KHÔNG sửa code trên máy. Nếu GitHub Desktop báo xung đột / có thay đổi: tab **Changes** → chuột phải → **Discard all changes** → rồi **Pull** lại. Dữ liệu app (tài khoản, khách, mẫu) nằm ở `%APPDATA%` nên không bị ảnh hưởng.
- Có bản mới thì chạy lại `2-chay-thu.bat` (nếu Claude báo có đổi thư viện thì chạy `1-cai-dat.bat` trước).
- File cài đặt `.exe` của mỗi bản phát hành: trang repo trên GitHub → **Releases**.
- Repo là **public**: không đăng ảnh chụp có tên/SĐT/tin nhắn của khách lên GitHub (kể cả Issues).

## 1. Cài Node.js (chỉ 1 lần, trên máy code)
- Vào https://nodejs.org → tải bản **LTS** → cài, bấm Next đến hết.

## 2. Chạy 3 file `.bat` (bấm đúp)
1. **`1-cai-dat.bat`** – tải thư viện. Chỉ làm lần đầu (hoặc khi được dặn làm lại).
2. **`2-chay-thu.bat`** – mở app để thử. Thoát app: chuột phải biểu tượng **GCR** dưới khay (góc phải taskbar) → **Thoát**.
3. **`3-dong-goi.bat`** – tạo file cài đặt. Xong sẽ tự mở thư mục `dist` có file
   `Tong-hop-tin-nhan-GCR-Setup-1.0.0.exe`.

Lỗi "Cannot create symbolic link" khi đóng gói: chuột phải `3-dong-goi.bat` → **Run as administrator**.

## 3. Cài lên máy tiệm
- Chép file `Tong-hop-tin-nhan-GCR-Setup-x.x.x.exe` sang máy tiệm → bấm đúp.
- Windows hiện cảnh báo xanh (SmartScreen): bấm **More info → Run anyway**.
- App tự cài, tự mở, tự chạy khi bật máy (tắt được ở menu khay).
- Đăng nhập từng tài khoản trong app một lần là xong.

## 4. Cập nhật bản mới
1. Mở `package.json`, tăng số `"version"` (ví dụ `1.0.0` → `1.0.1`).
2. Chạy `3-dong-goi.bat`.
3. Trên máy tiệm: thoát app (khay → Thoát), rồi cài đè file `.exe` mới.
   Tài khoản, đăng nhập, dữ liệu vẫn giữ nguyên.

## 5. Sao lưu dữ liệu
- Thoát app trước (khay → Thoát).
- Bấm `Windows + R`, gõ `%APPDATA%\TongHopTinNhanGCR` → Enter.
- Chép **cả thư mục này** ra USB/Google Drive.
  - `data\` – tài khoản (`accounts.json`), khách hàng (`customers.json`), nhãn (`labels.json`), nhật ký đổi nhãn (`events.jsonl`).
  - `Partitions\` – phiên đăng nhập của từng tài khoản.
- Khôi phục: thoát app, chép thư mục đó đè lại vào chỗ cũ.

## 6. Dùng app
- **Tin nhắn | Bình luận**: công tắc trên cùng thanh bên.
- Chế độ **Tin nhắn** chỉ hiện danh sách chat + khung chat (Instagram, TikTok, Threads đã ẩn menu Trang chủ, Reels, Ghi chú...). Bấm vào trang cá nhân hoặc bài đăng trong chat thì mở bằng trình duyệt.
- Chế độ **Bình luận** chỉ hiện danh sách bình luận:
  - Instagram: app tự mở bảng Thông báo và tự chọn nút lọc **Comments** (không hiện lượt thích/theo dõi). Bấm 1 bình luận để mở bài và trả lời, bấm nút xanh **← Danh sách bình luận** để quay lại.
  - TikTok: trang Bình luận của TikTok Studio (tài khoản cá nhân từ 18 tuổi dùng được).
  - Threads: trang Hoạt động.
  - Nút xanh **💬 Nhắn tin** cạnh tên người bình luận (Instagram, TikTok): bấm vào là app chuyển sang tab Tin nhắn và mở cuộc trò chuyện riêng với người đó. App chỉ mở khung chat, KHÔNG tự gửi gì.
- **Chuột phải** một tài khoản: Đổi tên · Tải lại · Đăng xuất · Xoá tài khoản.
- **Kéo thả** tài khoản để đổi thứ tự.
- Bấm **X** chỉ thu app xuống khay, app vẫn nhận tin.
- Trong trang: `F5` tải lại, `Ctrl` + `+`/`-`/`0` phóng to/thu nhỏ, chuột phải để chép/dán.
- Tab **Bình luận** của một tài khoản chỉ bắt đầu đếm thông báo sau khi bạn mở nó lần đầu.

## 7. Nhãn khách hàng (Bản 1B)
- Ở chế độ **Tin nhắn**, khung **Khách hàng** bên phải tự đọc tên khách đang chat.
  - Đọc sai hoặc không đọc được: bấm **Sửa** (hoặc "Chưa nhận ra khách – bấm để nhập tên") để nhập tên và SĐT. Tên sửa tay được ưu tiên cho các lần sau.
  - **Tự thu thập thông tin:** khi khách gửi Tên / SĐT / Địa chỉ trong tin nhắn, app tự điền vào khung bên phải, có dấu 🟡 "App tự điền – kiểm tra lại". Đúng thì bấm **✓ Đúng rồi**, sai thì bấm **Sửa**. Thông tin đã xác nhận sẽ không bị ghi đè; nếu khách gửi số/địa chỉ khác, app hiện 💡 gợi ý để bấm **Dùng**.
  - App chỉ đọc tin nhắn **của khách** đang hiện trên màn hình (bỏ qua tin của shop), không lưu lại tin nhắn.
  - App không đọc được chữ trong ảnh. Tin cũ phải cuộn lên cho hiện ra.
- **Nhắc chọn nhãn:** khách vừa gửi SĐT → khung bên phải hiện 📌 "nhớ chọn nhãn" và các nút nhãn nhấp nháy viền cam. App **không tự gắn nhãn**. Khách đang có nhãn (ví dụ Bom hàng) thì hiện cảnh báo; bấm lại đúng nhãn đó để giữ, hoặc bấm **Để sau**.
- Bấm một nhãn để gắn. Mỗi khách chỉ 1 nhãn, chọn nhãn mới là thay nhãn cũ. **Bỏ nhãn** để xoá. Có thêm nhãn **Hoàn giày**.
  - Nút **»** thu gọn khung, **«** mở lại.
- **Khách đã chốt đơn** đủ 7 ngày (tính từ lúc gắn) tự chuyển sang **Khách cũ**. App kiểm tra khi mở và mỗi giờ.
- Nút **👥 Danh sách khách** (trên cùng thanh bên): **chỉ hiện khách đã có nhãn** (khách chưa có nhãn / bị bỏ nhãn tự ẩn, thông tin vẫn giữ trong máy). Tìm kiếm, lọc theo nhãn. **Sửa trực tiếp** Tên / SĐT / Địa chỉ ngay trong bảng (tự lưu khi bấm ra ngoài hoặc Enter, Esc để huỷ), đổi nhãn bằng ô chọn nhãn. **💬 Mở chat** để mở lại cuộc trò chuyện. **🏷️ Quản lý nhãn**: thêm, đổi tên, đổi màu, xoá nhãn.
- Cùng một người ở 2 tài khoản khác nhau được tính là 2 khách riêng.
- Mọi lần đổi nhãn (kể cả tự đổi) được ghi vào `data\events.jsonl`.

## 8. Tin nhắn mẫu & ảnh mẫu (Bản 2)
Thanh dưới trang web. App chỉ **dán vào ô chat**, KHÔNG BAO GIỜ tự gửi – bạn tự bấm Gửi.
- **💬 Tin nhắn mẫu:** bấm một nút (Lời chào, Bảng size, Phí ship, STK chuyển khoản, Bảo hành…) → nội dung được dán vào ô chat. Ở chế độ **Bình luận**: bấm vào ô trả lời bình luận trước, rồi bấm nút mẫu.
- **📁 Chọn ảnh từ máy** (chỉ chế độ Tin nhắn): chọn 1 hoặc nhiều ảnh → dán vào ô chat. Hoặc **kéo thả ảnh** từ máy vào thanh dưới.
- **🖼 Ảnh mẫu** (chỉ chế độ Tin nhắn): bấm ảnh → dán vào ô chat. **+ Thêm ảnh mẫu** để thêm ảnh (lưu trong `data\images`).
- Trang nào không nhận dán tự động → app báo **"Đã chép, hãy bấm Ctrl+V"**: bấm vào ô chat rồi Ctrl+V.
- **✎ Chỉnh sửa** (mỗi nhóm có 1 nút): tin nhắn mẫu có ✎ sửa / ✕ xoá, **+ Thêm mẫu**; ảnh mẫu có ✎ đổi tên / ✕ xoá; **kéo** để đổi thứ tự; bấm **✓ Xong** để thoát. Xoá luôn hỏi lại.
- 5 mẫu có sẵn chỗ **[..]** (STK, phí ship, bảng size…) – nhớ vào ✎ Chỉnh sửa để điền thông tin thật của tiệm.
- Nút **▾** thu gọn thanh cho chat rộng hơn, **▴** để mở lại.
- Mẫu dùng chung cho mọi tài khoản. Lưu trong `data\templates.json` và `data\images.json`.
- Muốn 1 mẫu có **nhiều cách viết**: trong ✎ Chỉnh sửa, viết các cách, ngăn nhau bằng một dòng chỉ có `---`. App dùng lần lượt từng cách.

## 9. An toàn tài khoản (1.2.1) – nút **🛡 An toàn** ở cuối cột trái
Giúp giảm nguy cơ Instagram/TikTok tạm chặn nhắn tin. App **không chặn cứng**, chỉ nhắc.
- **Nhắc khi mở chat quá nhanh:** bấm 💬 Nhắn tin ở tab Bình luận quá **8 lần / 10 phút** → hộp nhắc **Vẫn mở** / **Nghỉ 1 xíu (5 phút)**.
- **Nhắc khi mở nhiều trong ngày:** quá **50 lần / ngày / tài khoản** → **Vẫn mở** / **Nghỉ 1 xíu (1 tiếng)**.
- Trong giờ nghỉ, nút 💬 hiện **"Nghỉ còn m:ss"** (màu xám). Bấm vào vẫn hỏi **Vẫn mở** / **Tiếp tục nghỉ**. Hết giờ, cột trái báo **"Hết giờ nghỉ…"**.
- Chỉ đếm lần bấm 💬 ở tab Bình luận. **Trả lời khách tự nhắn vào không bị đếm.**
- **Tự đổi câu chữ:** dán cùng 1 tin mẫu quá 4 lần trong 30 phút → từ lần 5 app tự đổi phần chào (Dạ / Dạ vâng / Dạ anh/chị ơi / Vâng ạ) và phần kết (ạ / nhé / nha…). Giá, size, [..] giữ nguyên. Vẫn nên đọc lại trước khi bấm Gửi.
- **Tự điền SĐT, địa chỉ từ tin nhắn:** tắt thì app không đọc nội dung tin nhắn nữa – phải tự nhập thông tin khách, và không còn lời nhắc chọn nhãn.
- Các con số sửa được trong ô 🛡 An toàn. Nền tảng không công bố giới hạn chính thức, đây là mức tự chọn cho an toàn.
- Nên làm thêm: thêm tên khách / tên mẫu giày vào tin nhắn, ưu tiên trả lời bình luận "shop ib bạn rồi nha" để khách tự nhắn vào, gặp "Action blocked" thì dừng thao tác đó.

## 10. Lưu ý
- Zalo chỉ cho 1 phiên trên máy tính: mở nick nào trong app thì Zalo PC của nick đó có thể bị đăng xuất.
- Nếu nền tảng đổi giao diện làm số chưa đọc sai, chỉ cần sửa file trong `src/adapters/`.
