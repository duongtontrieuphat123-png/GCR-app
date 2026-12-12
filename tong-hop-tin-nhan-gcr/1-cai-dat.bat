@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Buoc 1 - Cai dat
echo ================================================
echo   BƯỚC 1: CÀI ĐẶT THƯ VIỆN (chỉ cần làm 1 lần)
echo ================================================
echo.
where node >nul 2>nul
if errorlevel 1 goto nonode
echo Đang tải thư viện, có thể mất vài phút, vui lòng chờ...
echo.
call npm install
if errorlevel 1 goto fail
echo.
echo ================================================
echo   XONG! Bây giờ bấm đúp file 2-chay-thu.bat
echo ================================================
goto end

:fail
echo.
echo [LỖI] Cài đặt không thành công.
echo Kiểm tra kết nối mạng rồi chạy lại file này.
echo Nếu vẫn lỗi, chụp màn hình cửa sổ này gửi cho người hỗ trợ.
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
