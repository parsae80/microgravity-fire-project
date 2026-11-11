#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MODE="${1:-all}"

usage() {
  echo "Usage: ./dev.sh [all|frontend|backend]"
}

case "$MODE" in
  all|frontend|backend) ;;
  -h|--help|help) usage; exit 0 ;;
  *) usage >&2; exit 2 ;;
esac

run_frontend() {
  cd "$ROOT/frontend"
  exec npm run dev
}

run_backend() {
  cd "$ROOT"
  if [[ -x "$ROOT/.venv/bin/python" ]]; then
    PYTHON="$ROOT/.venv/bin/python"
  else
    PYTHON="${PYTHON:-python3}"
  fi
  exec "$PYTHON" -m uvicorn backend.main:app --reload --port 8000
}

if [[ "$MODE" == frontend ]]; then
  run_frontend
elif [[ "$MODE" == backend ]]; then
  run_backend
else
  run_frontend &
  FRONTEND_PID=$!
  run_backend &
  BACKEND_PID=$!

  cleanup() {
    kill "$FRONTEND_PID" "$BACKEND_PID" 2>/dev/null || true
    wait "$FRONTEND_PID" "$BACKEND_PID" 2>/dev/null || true
  }
  trap cleanup EXIT
  trap 'exit 130' INT
  trap 'exit 143' TERM

  while kill -0 "$FRONTEND_PID" 2>/dev/null && kill -0 "$BACKEND_PID" 2>/dev/null; do
    sleep 1
  done

  if ! kill -0 "$FRONTEND_PID" 2>/dev/null; then
    wait "$FRONTEND_PID" 2>/dev/null || STATUS=$?
    kill "$BACKEND_PID" 2>/dev/null || true
    wait "$BACKEND_PID" 2>/dev/null || true
  else
    wait "$BACKEND_PID" 2>/dev/null || STATUS=$?
    kill "$FRONTEND_PID" 2>/dev/null || true
    wait "$FRONTEND_PID" 2>/dev/null || true
  fi
  exit "${STATUS:-0}"
fi
