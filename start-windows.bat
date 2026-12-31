@echo off
title WanderLust
rem Save the path before cd: %~dp0 can change afterwards.
set "ROOT=%~dp0"
cd /d "%ROOT%"

if exist ".node\node.exe" set "PATH=%ROOT%.node;%PATH%"
where node >nul 2>nul
if errorlevel 1 goto getnode
node -e "process.exit(+process.versions.node.split('.')[0] >= 22 ? 0 : 1)"
if errorlevel 1 goto getnode

:checked
if not exist "server\node_modules" goto setup
if not exist "client\node_modules" goto setup
rem Reinstall when package-lock.json changed since the last setup.
fc /b "server\package-lock.json" "server\node_modules\.installed-lock" >nul 2>nul
if errorlevel 1 goto setup
fc /b "client\package-lock.json" "client\node_modules\.installed-lock" >nul 2>nul
if errorlevel 1 goto setup
goto run

:setup
echo Installing packages. This runs once and can take a few minutes...
call npm run setup
if errorlevel 1 goto failed
copy /y "server\package-lock.json" "server\node_modules\.installed-lock" >nul
copy /y "client\package-lock.json" "client\node_modules\.installed-lock" >nul

:run
if /i "%~1"=="test" goto test
echo.
echo Starting WanderLust. The website opens in your browser in about 20 seconds.
echo Keep this window open. Press Ctrl+C to stop.
echo.
start "" /min cmd /c "timeout /t 20 /nobreak >nul & start http://localhost:5173"
call npm start
pause
exit /b

:test
echo Running all tests. This can take a few minutes...
echo.
call npm test > test-results.txt 2>&1
type test-results.txt
echo.
echo Saved to test-results.txt
pause
exit /b

rem Portable Node.js 24 LTS from nodejs.org, kept in .node inside this folder.
rem Nothing is installed system-wide. Delete .node to remove it.
:getnode
if exist ".node\node.exe" goto nonode
echo Node.js 22+ was not found. Downloading a private copy from nodejs.org...
set "BASE=https://nodejs.org/dist/latest-v24.x"
set "TMPD=%ROOT%.node-download"
if not exist "%TMPD%" mkdir "%TMPD%"
curl.exe -fsSL "%BASE%/SHASUMS256.txt" -o "%TMPD%\sums.txt"
if errorlevel 1 goto nonode
set "SUM="
set "ZIP="
for /f "tokens=1,2" %%a in ('findstr /c:"-win-x64.zip" "%TMPD%\sums.txt"') do (
  set "SUM=%%a"
  set "ZIP=%%b"
)
if not defined ZIP goto nonode
curl.exe -fL "%BASE%/%ZIP%" -o "%TMPD%\%ZIP%"
if errorlevel 1 goto nonode
certutil -hashfile "%TMPD%\%ZIP%" SHA256 | findstr /i "%SUM%" >nul
if errorlevel 1 goto badsum
echo Checksum OK. Unpacking...
tar.exe -xf "%TMPD%\%ZIP%" -C "%TMPD%"
if errorlevel 1 goto nonode
move "%TMPD%\%ZIP:~0,-4%" "%ROOT%.node" >nul
if not exist ".node\node.exe" goto nonode
rmdir /s /q "%TMPD%"
set "PATH=%ROOT%.node;%PATH%"
goto checked

:badsum
echo The Node.js download does not match its published checksum, so it was not used.
echo Delete the .node-download folder and try again.
pause
exit /b 1

:nonode
echo Node.js 22 or newer is needed. Install the LTS version from https://nodejs.org
echo Then close this window and double-click this file again.
pause
exit /b 1

:failed
echo Setup failed. Send a screenshot of this window.
pause
exit /b 1
