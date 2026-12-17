@echo off
cd /d "%~dp0"
if "%~1"=="" (
  echo Usage: push_yt.bat "https://www.youtube.com/watch?v=..."
  exit /b 1
)
backend\.venv\Scripts\python.exe -m backend.push_to_cloudflare "%~1"
