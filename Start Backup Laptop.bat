@echo off
title Pitch Poll BACKUP - keep this window open
cd /d "%~dp0"
rem The event runs on the online site. This laptop copies it every 5 s and is ready to take over if it goes down.
powershell -NoProfile -Command "try { Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8787/rest/v1/rpc/get_state -ContentType application/json -Body '{}' -TimeoutSec 3 | Out-Null; exit 0 } catch { exit 1 }"
if not errorlevel 1 (echo Pitch Poll is already running in another window. Nothing was changed. & start "" http://localhost:8787/host.html & timeout /t 4 >nul & exit /b 0)
where node >nul 2>nul || (echo Node.js is not installed on this laptop. Install it from https://nodejs.org then double-click again. & pause & exit /b 1)
if not exist "node_modules\" (echo First run on this laptop: installing, this takes a minute... & call npm install --no-audit --no-fund || goto :fail)
echo Preparing the website...
call npm run build --silent >nul 2>nul || (if exist "dist\index.html" (echo Could not rebuild, using the last good version.) else goto :fail)
echo Starting the backup (the previous laptop session is archived first)...
node local\server.mjs --fresh --mirror --no-browser
echo.
echo Pitch Poll has stopped. Everything was saved in Documents\Pitch Poll Archive.
pause
exit /b 0
:fail
echo.
echo Something went wrong (see the messages above). Take a photo of this window and send it to whoever set this up.
pause
exit /b 1
