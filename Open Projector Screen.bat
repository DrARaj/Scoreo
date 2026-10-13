@echo off
rem Opens the projector screen full screen with sound allowed (no click needed).
rem If Pitch Poll is not running, starts it with Resume Last Session, which opens the projector itself.
cd /d "%~dp0"
powershell -NoProfile -Command "try { Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8787/rest/v1/rpc/get_state -ContentType application/json -Body '{}' -TimeoutSec 3 | Out-Null; exit 0 } catch { exit 1 }"
if errorlevel 1 (
  start "Pitch Poll - keep this window open" "%~dp0Resume Last Session.bat"
  exit /b 0
)
start "" msedge --user-data-dir="%~dp0local-data\projector-browser" --autoplay-policy=no-user-gesture-required --no-first-run --no-default-browser-check --start-fullscreen --app="http://localhost:8787/screen.html"
