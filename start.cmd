@echo off
setlocal
cd /d "%~dp0"

where npm >nul 2>nul
if errorlevel 1 (
    echo Node.js and npm are required to start the game. Install Node.js and try again.
    pause
    exit /b 1
)

if not exist "node_modules\vite\bin\vite.js" (
    call npm ci
    if errorlevel 1 (
        pause
        exit /b 1
    )
)

if not exist "dist\index.html" (
    echo No build found. Building once before starting...
    call npm run build
    if errorlevel 1 (
        pause
        exit /b 1
    )
)

echo Opening http://localhost:4173 - refresh the tab if the server is still starting.
start "" "http://localhost:4173"
call npm start
if errorlevel 1 (
    echo Server failed to start. Refreshing dependencies and retrying...
    call npm ci
    if errorlevel 1 (
        pause
        exit /b 1
    )
    call npm run build
    if errorlevel 1 (
        pause
        exit /b 1
    )
    start "" "http://localhost:4173"
    call npm start
    if errorlevel 1 (
        pause
        exit /b 1
    )
)
