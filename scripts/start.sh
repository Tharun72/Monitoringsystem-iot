#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ ! -f ".env" ]; then
  cp .env.example .env
  echo "Created .env from .env.example"
fi

set -a
# shellcheck disable=SC1091
. ./.env
set +a

if [ ! -x ".venv/bin/python" ]; then
  echo "Creating root virtual environment..."
  python3 -m venv .venv
fi

PYTHON="$ROOT_DIR/.venv/bin/python"

if ! "$PYTHON" -c "import fastapi, pydantic_settings, serial, sqlalchemy, uvicorn" >/dev/null 2>&1; then
  echo "Installing backend Python dependencies..."
  (
    cd backend
    "$PYTHON" -m pip install -e .
  )
fi

if [ ! -d "frontend/node_modules" ]; then
  echo "Installing frontend dependencies..."
  (
    cd frontend
    npm ci
  )
fi

if [ ! -f "frontend/dist/index.html" ]; then
  echo "Building frontend bundle..."
  (
    cd frontend
    npm run build
  )
fi

APP_HOST="${APP_HOST:-127.0.0.1}"
ORIGINAL_APP_PORT="${APP_PORT:-8000}"
APP_PORT="$ORIGINAL_APP_PORT"

while ! "$PYTHON" -c "import socket; s=socket.socket(); s.bind(('127.0.0.1', int('$APP_PORT'))); s.close()" >/dev/null 2>&1; do
  APP_PORT=$((APP_PORT + 1))
  if [ "$APP_PORT" -gt 8100 ]; then
    echo "No available localhost port between $ORIGINAL_APP_PORT and 8100." >&2
    exit 1
  fi
done

if [ "$APP_PORT" != "$ORIGINAL_APP_PORT" ]; then
  echo "Port $ORIGINAL_APP_PORT is unavailable; using $APP_PORT."
fi

export APP_HOST APP_PORT

echo "Starting DrainGuard server at http://${APP_HOST}:${APP_PORT} ..."
cd backend
exec "$PYTHON" -m app
