@echo off
setlocal EnableExtensions EnableDelayedExpansion

rem Nexus SCM Core (Vite) launcher
rem - Default: host 0.0.0.0, port 5173
rem - Provides interactive actions: start / restart / open / kill / custom port

rem Debug mode:
rem - In cmd:  set SCM_LAUNCHER_DEBUG=1 && start-scm-core-5173.bat
if defined SCM_LAUNCHER_DEBUG (
  echo [DEBUG] Debug mode enabled.
  echo [DEBUG] CMDCMDLINE=%CMDCMDLINE%
  echo [DEBUG] SCRIPT=%~f0
  echo [DEBUG] CWD=%CD%
)

set "SCRIPT_DIR=%~dp0"
if defined SCM_LAUNCHER_DEBUG echo [DEBUG] STEP=after_SCRIPT_DIR  SCRIPT_DIR=%SCRIPT_DIR%
set "APP_DIR=%SCRIPT_DIR%nexus-erp---scm-core"
if defined SCM_LAUNCHER_DEBUG echo [DEBUG] STEP=after_APP_DIR     APP_DIR=%APP_DIR%
set "DEFAULT_PORT=5173"
if defined SCM_LAUNCHER_DEBUG echo [DEBUG] STEP=after_DEFAULT_PORT DEFAULT_PORT=%DEFAULT_PORT%
set "DEFAULT_HOST=0.0.0.0"
if defined SCM_LAUNCHER_DEBUG echo [DEBUG] STEP=after_DEFAULT_HOST DEFAULT_HOST=%DEFAULT_HOST%

if not exist "%APP_DIR%\package.json" (
  echo [ERROR] Cannot find SCM core at: "%APP_DIR%"
  echo [ERROR] Missing "%APP_DIR%\package.json"
  echo.
  pause
  exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
  echo [ERROR] npm was not found in PATH.
  echo - Install Node.js ^(includes npm^), then re-run this launcher.
  echo.
  pause
  exit /b 1
)

cd /d "%APP_DIR%" || (
  echo [ERROR] Failed to cd into: "%APP_DIR%"
  echo.
  pause
  exit /b 1
)

if not defined VITE_BACKEND_URL (
  set "VITE_BACKEND_URL=http://localhost:4000"
)

:menu
cls
echo ==================================================
echo Nexus ERP - SCM Core Dev Launcher
echo ==================================================
echo App dir : %APP_DIR%
echo URL     : http://localhost:%DEFAULT_PORT%/
echo.
echo [1] Start dev server (host %DEFAULT_HOST% ^| port %DEFAULT_PORT%)
echo [2] Restart dev server (kill port %DEFAULT_PORT% then start)
echo [3] Open browser (http://localhost:%DEFAULT_PORT%/)
echo [4] Kill process using port %DEFAULT_PORT%
echo [5] Start dev server with custom port
echo [Q] Quit
echo.
set /p "CHOICE=Select an option: "

if /i "%CHOICE%"=="1" goto start_default
if /i "%CHOICE%"=="2" goto restart_default
if /i "%CHOICE%"=="3" goto open_default
if /i "%CHOICE%"=="4" goto kill_default
if /i "%CHOICE%"=="5" goto start_custom
if /i "%CHOICE%"=="Q" goto end

echo.
echo [WARN] Unknown option: "%CHOICE%"
timeout /t 1 >nul
goto menu

:start_default
echo.
echo [INFO] Starting dev server on %DEFAULT_HOST%:%DEFAULT_PORT% ...
echo [INFO] Press Ctrl+C to stop.
echo.
npm run dev -- --host %DEFAULT_HOST% --port %DEFAULT_PORT%
echo.
echo [INFO] Dev server exited.
pause
goto menu

:restart_default
call :kill_port %DEFAULT_PORT%
goto start_default

:open_default
start "" "http://localhost:%DEFAULT_PORT%/"
goto menu

:kill_default
call :kill_port %DEFAULT_PORT%
echo.
pause
goto menu

:start_custom
set "PORT="
echo.
set /p "PORT=Enter port (e.g., 5173): "
if "%PORT%"=="" (
  echo [WARN] Port is empty.
  timeout /t 1 >nul
  goto menu
)

for /f "delims=0123456789" %%A in ("%PORT%") do (
  echo [ERROR] Invalid port: "%PORT%". Must be numeric.
  echo.
  pause
  goto menu
)

echo.
echo [INFO] Starting dev server on %DEFAULT_HOST%:%PORT% ...
echo [INFO] Press Ctrl+C to stop.
echo.
npm run dev -- --host %DEFAULT_HOST% --port %PORT%
echo.
echo [INFO] Dev server exited.
pause
goto menu

rem -----------------------
rem Helpers
rem -----------------------
:kill_port
set "TARGET_PORT=%~1"
set "KILLED_ANY=0"

echo.
echo [INFO] Looking for LISTENING processes on port %TARGET_PORT% ...

for /f "tokens=5" %%P in ('netstat -aon ^| findstr /i ":%TARGET_PORT%" ^| findstr /i "LISTENING"') do (
  if not "%%P"=="" (
    echo [INFO] Killing PID %%P ...
    taskkill /F /PID %%P >nul 2>nul
    if not errorlevel 1 (
      set "KILLED_ANY=1"
    ) else (
      echo [WARN] Failed to kill PID %%P (may require elevated permissions).
    )
  )
)

if "%KILLED_ANY%"=="0" (
  echo [INFO] No LISTENING process found on port %TARGET_PORT%.
) else (
  echo [INFO] Done.
)
exit /b 0

:end
endlocal
exit /b 0

