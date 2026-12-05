#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ ! -f ".env" ]; then
  cp .env.example .env
  echo "Created .env from .env.example"
fi

if [ ! -f "frontend/dist/index.html" ]; then
  echo "Building frontend bundle..."
  (
    cd frontend
    if [ ! -d "node_modules" ]; then
      npm install
    fi
    npm run build
  )
fi

echo "Starting DrainGuard server at http://127.0.0.1:8000 ..."
cd backend
exec python3 -m uvicorn app.main:app --host 127.0.0.1 --port 8000
