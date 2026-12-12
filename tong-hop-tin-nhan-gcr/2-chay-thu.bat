@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Buoc 2 - Chay thu
echo ================================================
echo   BƯỚC 2: CHẠY THỬ APP
echo ================================================
echo.
where node >nul 2>nul
if errorlevel 1 goto nonode
if not exist "node_modules\electron" goto noinstall
echo Đang mở app... Đóng app bằng: chuột phải biểu tượng GCR dưới khay → Thoát.
echo Đừng tắt cửa sổ đen này khi đang chạy thử.
echo.
call npm start
if errorlevel 1 goto fail
echo.
echo App đã đóng.
goto end

:noinstall
echo [LỖI] Chưa cài thư viện. Hãy bấm đúp file 1-cai-dat.bat trước.
goto end

:fail
echo.
echo [LỖI] App không chạy được. Chụp màn hình cửa sổ này gửi cho người hỗ trợ.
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
