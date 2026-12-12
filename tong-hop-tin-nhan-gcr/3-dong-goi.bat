@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Buoc 3 - Dong goi file cai dat
echo ================================================
echo   BƯỚC 3: TẠO FILE CÀI ĐẶT .exe
echo ================================================
echo.
where node >nul 2>nul
if errorlevel 1 goto nonode
if not exist "node_modules\electron-builder" goto noinstall
echo Nhớ: trước khi đóng gói bản mới, tăng số "version" trong package.json.
echo Đang đóng gói, lần đầu có thể mất 5-10 phút, vui lòng chờ...
echo.
call npm run dist
if errorlevel 1 goto fail
echo.
echo ================================================
echo   XONG! File cài đặt nằm trong thư mục "dist":
echo   Tong-hop-tin-nhan-GCR-Setup-x.x.x.exe
echo   Chép file đó sang máy tiệm rồi bấm đúp để cài.
echo ================================================
start "" "%~dp0dist"
goto end

:noinstall
echo [LỖI] Chưa cài thư viện. Hãy bấm đúp file 1-cai-dat.bat trước.
goto end

:fail
echo.
echo [LỖI] Đóng gói không thành công.
echo - Nếu thấy chữ "Cannot create symbolic link": tắt cửa sổ này,
echo   chuột phải file 3-dong-goi.bat → "Run as administrator" rồi chạy lại.
echo - Nếu app đang mở: thoát app (chuột phải biểu tượng dưới khay → Thoát) rồi chạy lại.
echo - Vẫn lỗi: chụp màn hình cửa sổ này gửi cho người hỗ trợ.
goto end

:nonode
echo.
echo [LỖI] Máy chưa có Node.js.
echo Hãy tải và cài Node.js bản LTS tại https://nodejs.org rồi chạy lại file này.
echo Cài xong Node.js nhớ TẮT cửa sổ này và mở lại.
goto end

:end
echo.
pause
