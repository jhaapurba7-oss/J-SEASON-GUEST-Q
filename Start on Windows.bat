@echo off
setlocal
title JSeason Guest Ordering - Restaurant Receiver
cd /d "%~dp0web"

rem Keep the same local origin so the browser's saved receiver pairing is retained.
if not exist "config.js" (
  echo ERROR: web\config.js is missing.
  echo Restore the complete JSeason Guest Ordering release folder before starting.
  pause
  exit /b 1
)

set "PY=py -3"
where py >nul 2>nul || set "PY=python"
%PY% --version >nul 2>nul || (
  echo Python 3 is not installed. Install Python 3 from python.org, then run this again.
  pause
  exit /b 1
)

rem Do not silently open an older server that is still holding port 8000.
netstat -ano -p tcp | findstr /R /C:":8000 .*LISTENING" >nul
if not errorlevel 1 (
  echo Port 8000 is already in use.
  echo Close the previous JSeason Guest Ordering server window, wait a moment, then run this file again.
  echo Do not clear browser data or re-pair the receiver.
  pause
  exit /b 2
)

rem Keep the restaurant receiver online while the PC is locked or its display is off.
rem Sleep suspends Windows processes and networking, so disable sleep/hibernate on AC power only.
powercfg /change standby-timeout-ac 0
if errorlevel 1 echo WARNING: Could not disable automatic sleep on AC power. Run this launcher as an administrator or adjust Windows Power settings.
powercfg /change hibernate-timeout-ac 0
if errorlevel 1 echo WARNING: Could not disable automatic hibernation on AC power.
echo.
echo Power policy: screen may turn off, but the PC must remain awake and plugged in.
echo Locking Windows is OK. Sleep or hibernation stops the receiver until Windows wakes.
echo Keep this server window open; closing it stops the local receiver server.
echo Starting JSeason Guest Ordering receiver at http://localhost:8000/staff.html
start "" /b cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:8000/staff.html"
%PY% -m http.server 8000
pause
