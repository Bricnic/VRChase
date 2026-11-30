@echo off
setlocal
cd /d "%~dp0"
REM Host the game on the LAN over HTTPS so a Quest headset can join.
REM Usage: host_local_network_server.cmd [address] [port]
REM   address defaults to this PC's Wi-Fi IPv4 (192.168.* preferred, else 10.*).
REM   port defaults to 4173, falls back to 4174.

where npm >nul 2>nul
if errorlevel 1 (
    echo Node.js and npm are required. Install Node.js and try again.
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

set ADDRESS=%~1
if "%ADDRESS%"=="" (
    for /f "delims=" %%A in ('powershell -NoProfile -Command "Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -like '192.168.*' -or $_.IPAddress -like '10.*' } | Select-Object -First 1 -ExpandProperty IPAddress"') do set "ADDRESS=%%A"
)
if "%ADDRESS%"=="" (
    echo Could not detect a LAN IPv4 address. Pass it explicitly:
    echo   %~nx0 192.168.1.5
    echo.
    echo This PC on your LAN:
    ipconfig | findstr "IPv4" | findstr "192.168."
    ipconfig | findstr "IPv4" | findstr " 10."
    pause
    exit /b 1
)

set PORT=%~2
if "%PORT%"=="" set PORT=4173
netstat -ano | findstr ":%PORT% " | findstr "LISTENING" >nul 2>nul
if not errorlevel 1 (
    if "%~2"=="" (
        echo Port 4173 is busy (your desktop server?). Falling back to 4174.
        set PORT=4174
        netstat -ano | findstr ":4174 " | findstr "LISTENING" >nul 2>nul
        if not errorlevel 1 (
            echo Port 4174 is busy too. Stop the other server or pass a free port.
            pause
            exit /b 1
        )
    ) else (
        echo Port %PORT% is already in use. Pick another port or stop that server.
        pause
        exit /b 1
    )
)

REM Firewall rule needs admin: re-launch elevated on first run.
net session >nul 2>nul
if errorlevel 1 (
    echo Requesting administrator rights to open the firewall port...
    powershell -NoProfile -Command "Start-Process '%~f0' -ArgumentList '%ADDRESS% %PORT%' -Verb RunAs"
    exit /b 0
)

netsh advfirewall firewall show rule name="VRChase Quest %PORT%" >nul 2>nul
if errorlevel 1 (
    netsh advfirewall firewall add rule name="VRChase Quest %PORT%" dir=in action=allow protocol=TCP localport=%PORT% profile=private >nul
    if errorlevel 1 (
        echo Could not add the firewall rule. Check the rule manually and re-run.
        pause
        exit /b 1
    )
    echo Firewall opened for TCP %PORT% on private networks.
) else (
    echo Firewall rule already present for TCP %PORT%.
)

echo.
echo This PC on your LAN:
ipconfig | findstr "IPv4" | findstr "192.168."
ipconfig | findstr "IPv4" | findstr " 10."
echo.
echo On desktop and Quest (same Wi-Fi): open https://%ADDRESS%:%PORT%/
echo in the browser, accept the certificate warning, create a room on
echo desktop, join from the headset with the code, and select Enter VR.
echo.
call npm run quest -- %ADDRESS% %PORT%
if errorlevel 1 (
    pause
    exit /b 1
)
