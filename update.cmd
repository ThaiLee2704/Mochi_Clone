@echo off
rem Cap nhat 1 cham: lay ban moi nhat tu GitHub roi bat lai server. Tien do hoc duoc giu nguyen.
cd /d "%~dp0"
echo Dang cap nhat...
git pull --ff-only
if errorlevel 1 (echo. & echo Khong cap nhat duoc. Kiem tra mang hoac git. & pause & exit /b 1)
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\restart.ps1
timeout /t 3 >nul
