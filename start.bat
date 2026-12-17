@echo off
setlocal
cd /d "%~dp0"

if not exist "backend\.venv\Scripts\python.exe" (
  echo Python venv not found. Run setup first or create backend\.venv.
  exit /b 1
)

if not exist "frontend\dist\index.html" (
  echo Building frontend...
  cd frontend
  call npm run build
  if errorlevel 1 exit /b 1
  cd ..
)

echo.
echo ========================================================
echo   YT Audio Offline Server starting on port 8000
echo   Local laptop URL:  http://localhost:8000
echo   For iPhone PWA, expose port 8000 over HTTPS using:
echo     cloudflared tunnel --url http://localhost:8000
echo   or Tailscale Serve:
echo     tailscale serve https / http://127.0.0.1:8000
echo ========================================================
echo.

backend\.venv\Scripts\python.exe -m uvicorn backend.server:app --host 0.0.0.0 --port 8000
