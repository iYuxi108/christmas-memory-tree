@echo off
setlocal
cd /d "%~dp0"
title Interactive 3D Christmas Tree
echo.
echo  Interactive 3D Christmas Tree
echo  ----------------------------

where node.exe >nul 2>&1
if errorlevel 1 goto :no_node
where npm.cmd >nul 2>&1
if errorlevel 1 goto :no_node
node -e "const [m,n]=process.versions.node.split('.').map(Number);process.exit(m>=23 || m===22 && n>=12 || m===20 && n>=19 ? 0 : 1)"
if errorlevel 1 goto :no_node
if not exist "node_modules\.bin\vite.cmd" goto :install
if not exist "node_modules\three\three.module.js" goto :install
node -e "require.resolve('vite');require.resolve('three')" >nul 2>&1
if not errorlevel 1 goto :serve

:install
echo  Installing local dependencies with npm...
if not exist ".cache\npm\_cacache" goto :online
call npm.cmd install --offline --cache .cache\npm --no-fund --no-audit
if not errorlevel 1 goto :serve
:online
call npm.cmd install --no-fund --no-audit
if errorlevel 1 goto :install_failed

:serve
echo.
echo  Open http://localhost:5173/ when Vite is ready.
echo  For phones, use the Network URL on your Wi-Fi.
echo  Keep this window open. Press Ctrl+C to stop Vite.
echo.
call npm.cmd run dev
if errorlevel 1 goto :server_failed
goto :finish

:no_node
echo  Install Node.js 22.12+ or Node.js 20.19+ with npm and try again.
goto :finish
:install_failed
echo  Dependency installation failed. Check your network and npm registry.
goto :finish
:server_failed
echo  Server failed. Check whether port 5173 is already in use.
:finish
echo.
pause
endlocal
