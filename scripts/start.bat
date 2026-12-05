@echo off
setlocal enabledelayedexpansion

cd /d "%~dp0\.."

if not exist ".env" (
    copy ".env.example" ".env" >nul
    echo Created .env from .env.example
)

set "APP_HOST=127.0.0.1"
set "APP_PORT=8000"
for /f "usebackq tokens=1,* delims==" %%A in (".env") do (
    if /I "%%A"=="APP_HOST" set "APP_HOST=%%B"
    if /I "%%A"=="APP_PORT" set "APP_PORT=%%B"
)

set "PYTHON=.venv\Scripts\python.exe"
if not exist "%PYTHON%" (
    echo Creating root virtual environment...
    py -3.12 -m venv .venv
    if errorlevel 1 (
        echo Root virtual environment creation failed.
        exit /b 1
    )
)

"%PYTHON%" -c "import fastapi, pydantic_settings, serial, sqlalchemy, uvicorn" >nul 2>&1
if errorlevel 1 (
    echo Installing backend Python dependencies...
    pushd backend
    "%CD%\..\%PYTHON%" -m pip install -e .
    if errorlevel 1 (
        popd
        echo Backend dependency installation failed.
        exit /b 1
    )
    popd
)

set "ORIGINAL_APP_PORT=%APP_PORT%"
for /l %%P in (%APP_PORT%,1,8100) do (
    if not defined APP_PORT_AVAILABLE (
        powershell -NoProfile -Command "try { $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, %%P); $listener.Start(); $listener.Stop(); exit 0 } catch { exit 1 }" >nul 2>&1
        if not errorlevel 1 set "APP_PORT_AVAILABLE=%%P"
    )
)
if defined APP_PORT_AVAILABLE (
    set "APP_PORT=%APP_PORT_AVAILABLE%"
)
if not "%APP_PORT%"=="%ORIGINAL_APP_PORT%" (
    echo Port %ORIGINAL_APP_PORT% is unavailable; using %APP_PORT%.
)

if not exist "frontend\node_modules" (
    echo Installing frontend dependencies...
    pushd frontend
    call npm ci
    if errorlevel 1 (
        popd
        echo Frontend dependency installation failed.
        exit /b 1
    )
    popd
)

if not exist "frontend\dist\index.html" (
    echo Building frontend bundle...
    pushd frontend
    call npm run build
    if errorlevel 1 (
        popd
        echo Frontend build failed.
        exit /b 1
    )
    popd
)

echo Starting DrainGuard server at http://%APP_HOST%:%APP_PORT% ...
pushd backend
set "APP_PORT=%APP_PORT%"
set "APP_HOST=%APP_HOST%"
"%CD%\..\%PYTHON%" -m app
popd
