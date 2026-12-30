@echo off
setlocal
title Guest Ordering - Restaurant Receiver
cd /d "%~dp0web"

rem Keep the same local origin so the browser's saved receiver pairing is retained.
if not exist "config.js" (
  echo ERROR: web\config.js is missing.
  echo Restore the complete Guest Ordering release folder before starting.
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
  echo Close the previous Guest Ordering server window, wait a moment, then run this file again.
  echo Do not clear browser data or re-pair the receiver.
  pause
  exit /b 2
)

rem Configure the active Windows power plan for continuous receiver operation on AC.
rem The screen can turn off; Windows itself must not sleep or hibernate.
echo Configuring Windows to stay awake while plugged in...
powercfg /change standby-timeout-ac 0
if errorlevel 1 echo WARNING: Could not disable AC sleep timeout. Check Windows Power settings.
powercfg /change hibernate-timeout-ac 0
if errorlevel 1 echo WARNING: Could not disable AC hibernation timeout.
rem If this is a laptop, closing its lid while plugged in will not put it to sleep.
powercfg /setacvalueindex scheme_current sub_buttons lidaction 0 >nul 2>nul
powercfg /setactive scheme_current

echo.
echo KEEP-AWAKE REQUIREMENTS
echo - Keep the PC connected to its power adapter.
echo - The display may turn off and Windows may be locked.
echo - Do NOT choose Sleep, Hibernate, Restart, or Shut down.
echo - If this is a laptop, closing the lid on AC is configured to do nothing.
echo - Keep this server window open; closing it stops the local receiver.
echo.
echo Starting receiver at http://localhost:8000/staff.html
start "" /b cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:8000/staff.html"
%PY% -m http.server 8000
pause
