@echo off
setlocal enabledelayedexpansion

cd /d "%~dp0\.."

if not exist ".env" (
    copy ".env.example" ".env" >nul
    echo Created .env from .env.example
)

if not exist "frontend\dist\index.html" (
    echo Building frontend bundle...
    pushd frontend
    if not exist "node_modules" call npm install
    call npm run build
    if errorlevel 1 (
        popd
        echo Frontend build failed.
        exit /b 1
    )
    popd
)

echo Starting DrainGuard server at http://127.0.0.1:8000 ...
pushd backend
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
popd
