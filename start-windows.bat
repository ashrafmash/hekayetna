@echo off
chcp 65001 >nul
title Hekayetna
cd /d "%~dp0"
echo.
echo   Hekayetna
echo   ========
echo.

where node >nul 2>nul
if %errorlevel%==0 goto :withnode

where py >nul 2>nul
if %errorlevel%==0 goto :withpython

where python >nul 2>nul
if %errorlevel%==0 goto :withpython

echo   Neither Node.js nor Python was found on this PC.
echo.
echo   Fastest: double-click index.html - the game runs in the browser.
echo   For phone-over-wifi: install Node.js from nodejs.org, then run this again.
echo.
pause
exit /b

:withnode
node server.js
goto :end

:withpython
echo   Starting with Python...
echo.
echo   On your phone open: http://YOUR-PC-IP:8080
echo   Type ipconfig in cmd to find your PC IP.
echo.
py -3 -m http.server 8080 --bind 0.0.0.0 2>nul || python -m http.server 8080 --bind 0.0.0.0
goto :end

:end
echo.
pause
