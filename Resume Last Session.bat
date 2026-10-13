@echo off
title Pitch Poll - keep this window open
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is not installed on this laptop. Install it from https://nodejs.org then double-click again. & pause & exit /b 1)
if not exist "node_modules\" (echo First run on this laptop: installing, this takes a minute... & call npm install --no-audit --no-fund || goto :fail)
echo Preparing the website...
call npm run build --silent >nul 2>nul || (if exist "dist\index.html" (echo Could not rebuild, using the last good version.) else goto :fail)
echo Resuming the last session...
node local\server.mjs --resume
echo.
echo Pitch Poll has stopped. Everything was saved in Documents\Pitch Poll Archive.
pause
exit /b 0
:fail
echo.
echo Something went wrong (see the messages above). Take a photo of this window and send it to whoever set this up.
pause
exit /b 1
