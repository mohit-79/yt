@echo off
cd /d "%~dp0"
backend\.venv\Scripts\python.exe -m backend.admin_sync
pause
