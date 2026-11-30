@echo off
setlocal
cd /d "%~dp0"
REM Host the game on the LAN over HTTPS so a Quest headset can join.
REM Usage: host_local_network_server.cmd [address] [port]
REM   address defaults to this PC's LAN IPv4 as seen by Node: 192.168.* first,
REM   then 10.*, then 172.16-31.*, so the Quest server always accepts it.
REM   port defaults to 4173, falls back to 4174.
REM If the port is taken with no free fallback, the owning process is shown
REM and you are offered the choice to kill it.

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
    for /f "delims=" %%A in ('node scripts/lan-address.mjs') do set "ADDRESS=%%A"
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
node scripts/lan-address.mjs "%ADDRESS%"
if errorlevel 1 (
    echo %ADDRESS% is not a usable LAN address on this PC. Usable addresses are listed above.
    echo Pass one explicitly, for example:
    echo   %~nx0 192.168.1.5
    pause
    exit /b 1
)
echo Using LAN address %ADDRESS%.

set PORT=%~2
if "%PORT%"=="" set PORT=4173

:check_port
netstat -ano | findstr ":%PORT% " | findstr "LISTENING" >nul 2>nul
if errorlevel 1 goto port_free
if not "%~2"=="" goto offer_kill
if "%PORT%"=="4174" goto offer_kill
echo Port %PORT% is busy ^(your desktop server?^). Falling back to 4174.
set PORT=4174
goto check_port

:offer_kill
set HOLDER=
for /f "tokens=5" %%P in ('netstat -ano ^| findstr ":%PORT% " ^| findstr "LISTENING"') do if not defined HOLDER set "HOLDER=%%P"
if defined HOLDER goto got_holder
netstat -ano | findstr ":%PORT% " | findstr "LISTENING" >nul 2>nul
if errorlevel 1 goto port_free
echo Port %PORT% is busy but the owning process ended before it could be identified.
echo Re-run the script to try again.
pause
exit /b 1

:got_holder
echo Port %PORT% is already in use by:
tasklist /FI "PID eq %HOLDER%"
set "KILL="
set /p "KILL=Kill PID %HOLDER% so this server can use port %PORT%? [y/N] "
if /i "%KILL%"=="y" goto do_kill
if /i "%KILL%"=="yes" goto do_kill
pause
exit /b 1

:do_kill
taskkill /F /PID %HOLDER%
if errorlevel 1 (
    echo Could not kill PID %HOLDER%. It may need administrator rights or already exited.
    pause
    exit /b 1
)
timeout /t 2 /nobreak >nul
netstat -ano | findstr ":%PORT% " | findstr "LISTENING" >nul 2>nul
if errorlevel 1 goto port_free
echo Port %PORT% is still busy after killing PID %HOLDER%. Something else may hold it.
pause
exit /b 1

:port_free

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
