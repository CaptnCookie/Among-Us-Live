@echo off
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed.
  echo Install Node.js 20 or newer: https://nodejs.org
  pause
  exit /b 1
)

for /f %%a in ('node -p "Number(process.versions.node.split('.')[0])"') do set NODE_MAJOR=%%a
if %NODE_MAJOR% LSS 20 (
  echo Node.js 20+ is required. Update Node.js: https://nodejs.org
  pause
  exit /b 1
)

if not exist node_modules (
  echo First start: installing dependencies...
  call npm install
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

echo Building the game...
call npm run build
if errorlevel 1 (
  pause
  exit /b 1
)

echo.
echo Starting the server. Phones join via the URL shown below.
echo.
call npm run start:server
pause
