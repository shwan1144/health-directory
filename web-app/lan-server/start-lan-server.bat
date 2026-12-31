@echo off
setlocal
cd /d "%~dp0..\backend"

if not exist ".env" (
  echo [ERROR] Missing web-app\backend\.env
  echo Run web-app\lan-server\setup-lan-server.ps1 first, or copy web-app\.env.lan.example to web-app\backend\.env
  pause
  exit /b 1
)

if not exist "dist\index.js" (
  echo [ERROR] Backend is not built yet. Run "npm run build" in web-app\backend and web-app\frontend.
  pause
  exit /b 1
)

if not exist "..\frontend\dist\index.html" (
  echo [WARN] Frontend build not found at web-app\frontend\dist\index.html
  echo Run "npm run build" in web-app\frontend so the server can serve the web UI.
)

echo Starting Contract Manager LAN Server...
node dist\index.js
if errorlevel 1 (
  echo.
  echo [ERROR] Server exited with an error. Check your PostgreSQL service and .env settings.
  pause
)
