#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

PYTHON_BIN="${PYTHON_BIN:-}"
if [[ -z "$PYTHON_BIN" ]]; then
  for candidate in python3.12 python3.11 python3.10; do
    if command -v "$candidate" >/dev/null 2>&1; then
      PYTHON_BIN="$candidate"
      break
    fi
  done
fi
if [[ -z "$PYTHON_BIN" ]]; then
  echo "需要 Python 3.10 或更高版本。"
  exit 1
fi

if [[ ! -d .venv ]]; then
  "$PYTHON_BIN" -m venv .venv
fi
.venv/bin/pip install -r requirements.txt

if [[ ! -f .env ]]; then
  cp .env.example .env
  echo "已创建 .env，请填写 DASHSCOPE_API_KEY。"
fi

cd web
if [[ ! -d node_modules ]]; then
  npm install
fi
cd "$ROOT_DIR"

cleanup() {
  trap - EXIT INT TERM
  kill "${BACKEND_PID:-}" "${FRONTEND_PID:-}" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

.venv/bin/uvicorn server.main:app --host 127.0.0.1 --port 8765 --reload &
BACKEND_PID=$!
cd web
npm run dev -- --host 127.0.0.1 &
FRONTEND_PID=$!
cd "$ROOT_DIR"

echo "YT2Poster: http://127.0.0.1:5173/yt/"
if command -v open >/dev/null 2>&1; then
  (sleep 2 && open "http://127.0.0.1:5173/yt/") &
fi
wait
