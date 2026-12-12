# GCR-app – Tổng hợp tin nhắn GCR

App desktop cho Windows, gom tin nhắn và bình luận của **Instagram, TikTok, Zalo, Threads** về một cửa sổ, có gắn nhãn khách hàng, tin nhắn mẫu và ảnh mẫu. App chỉ hiển thị và dán – **không bao giờ tự gửi tin**.

- Yêu cầu và trạng thái: [`docs/SPEC.md`](docs/SPEC.md)
- Code app: [`tong-hop-tin-nhan-gcr/`](tong-hop-tin-nhan-gcr/)
- Hướng dẫn dùng (tiếng Việt): [`tong-hop-tin-nhan-gcr/HUONG-DAN.md`](tong-hop-tin-nhan-gcr/HUONG-DAN.md)
- File cài đặt `.exe`: mục **Releases** của repo.

## Chạy trên máy (Windows)
1. Cài Node.js bản LTS.
2. GitHub Desktop → **Fetch origin → Pull** để lấy code mới.
3. Trong `tong-hop-tin-nhan-gcr\`: bấm đúp `1-cai-dat.bat` (lần đầu hoặc khi đổi thư viện) → `2-chay-thu.bat` để chạy thử → `3-dong-goi.bat` để tạo file `.exe`.

Repo là public: không đưa dữ liệu khách hàng, ảnh chụp có thông tin khách, khoá hay mật khẩu lên đây (xem SPEC mục 16.2).
