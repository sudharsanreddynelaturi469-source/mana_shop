@echo off
cd /d "%~dp0"
netstat -ano | findstr ":5000 " | findstr "LISTENING" >nul
if %errorlevel%==0 (
  echo Mana Shop is already running at http://127.0.0.1:5000 ...
  start "" http://127.0.0.1:5000
  exit /b 0
)
echo Starting Mana Shop at http://127.0.0.1:5000 ...
start "" /b cmd /c "timeout /t 2 /nobreak >nul && start "" http://127.0.0.1:5000"
".venv\Scripts\python.exe" app.py
pause
