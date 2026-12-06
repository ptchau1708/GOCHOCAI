@echo off
chcp 65001 >nul
setlocal EnableExtensions EnableDelayedExpansion
title Day GocHoc AI len GitHub
cd /d "%~dp0"

set "REPO=https://github.com/ptchau1708/GOCHOCAI.git"
set "BRANCH=main"

echo ==================================================
echo    ĐẨY GÓCHỌC AI LÊN GITHUB  (%REPO%)
echo ==================================================
echo.

rem --- 1. Kiểm tra Git ---
where git >nul 2>nul
if errorlevel 1 (
  echo [!] Máy chưa cài Git. Trang tải Git sẽ mở ra:
  echo     cài với các lựa chọn mặc định, xong bấm đúp lại tệp này.
  start "" "https://git-scm.com/download/win"
  goto :end
)

rem --- 2. Lần đầu: khởi tạo kho ---
if not exist ".git" (
  echo [1/5] Lần đầu chạy: khởi tạo kho Git...
  git init -q
  git branch -M %BRANCH%
)
git remote get-url origin >nul 2>nul
if errorlevel 1 (
  git remote add origin %REPO%
) else (
  git remote set-url origin %REPO%
)
git config user.name >nul 2>nul || git config user.name "ptchau1708"
git config user.email >nul 2>nul || git config user.email "ptchau1708@users.noreply.github.com"
git config core.autocrlf true

rem --- 3. Gom thay đổi ---
echo [2/5] Gom các tệp đã thay đổi...
git add -A

rem Chặn tệp bí mật (dù .gitignore đã loại trừ)
set "LEAK="
for /f "delims=" %%F in ('git diff --cached --name-only') do (
  echo %%F| findstr /i /r "private\.key bien-moi-truong \.env$ \.env\.local \.pem$" >nul && set "LEAK=%%F"
)
if defined LEAK (
  echo.
  echo [X] DỪNG: tệp bí mật "!LEAK!" sắp bị đưa lên GitHub.
  echo     Không đẩy gì cả. Hãy báo lại cho Claude.
  git reset -q
  goto :end
)

git diff --cached --quiet
if errorlevel 1 (
  echo.
  set "MSG="
  set /p "MSG=Ghi chú cho lần cập nhật này (bấm Enter để bỏ qua): "
  if "!MSG!"=="" set "MSG=Cập nhật %date% %time:~0,5%"
  git commit -q -m "!MSG!"
  echo [3/5] Đã lưu thay đổi: !MSG!
) else (
  echo [3/5] Không có thay đổi mới so với lần trước.
)

rem --- 4. Lấy bản trên GitHub (nếu có, vd. tệp README tạo trên web) ---
echo [4/5] Đối chiếu với bản trên GitHub...
git fetch -q origin 2>nul
git rev-parse -q --verify origin/%BRANCH% >nul 2>nul
if not errorlevel 1 (
  git merge -q origin/%BRANCH% --allow-unrelated-histories -X ours --no-edit >nul 2>nul
  if errorlevel 1 (
    git merge --abort >nul 2>nul
    echo [X] Không gộp được với bản trên GitHub. Hãy báo lại cho Claude.
    goto :end
  )
)

rem --- 5. Đẩy lên ---
echo [5/5] Đang đẩy lên GitHub (lần đầu sẽ hiện cửa sổ đăng nhập GitHub)...
git push -u origin %BRANCH%
if errorlevel 1 (
  echo.
  echo [X] Đẩy lên chưa được. Kiểm tra mạng / đăng nhập GitHub rồi bấm lại tệp này.
  goto :end
)

echo.
echo ==================================================
echo  XONG! Vercel sẽ tự triển khai bản mới sau 1-2 phút.
echo  Xem mã: https://github.com/ptchau1708/GOCHOCAI
echo ==================================================

:end
echo.
pause
