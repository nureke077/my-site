@echo off
chcp 65001 >nul
title Доктор Хвост — приложение для телефона
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js не установлен. Скачайте его с https://nodejs.org и запустите этот файл снова.
  pause
  exit /b 1
)
echo ============================================================
echo  Телефон и компьютер должны быть в ОДНОЙ сети Wi-Fi.
echo  Если Windows спросит про брандмауэр — нажмите «Разрешить доступ».
echo  На телефоне откройте в браузере один из адресов:
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do echo     http:/%%a:8000/app
echo ============================================================
start "" cmd /c "timeout /t 3 >nul & start http://127.0.0.1:8000/app"
set HOST=0.0.0.0
node src\server.js
echo.
echo Приложение остановлено.
pause
