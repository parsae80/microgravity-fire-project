#!/usr/bin/env bash
# One-time setup: installs backend (Python) and frontend (Node) dependencies
# and creates a .env file. Safe to run again.
#
# Usage: ./setup.sh [all|backend|frontend]
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MODE="${1:-all}"
MIN_PY_MINOR=10   # Python 3.10+
MIN_NODE=18       # Node 18+

case "$MODE" in
  all|backend|frontend) ;;
  -h|--help|help) echo "Usage: ./setup.sh [all|backend|frontend]"; exit 0 ;;
  *) echo "Usage: ./setup.sh [all|backend|frontend]" >&2; exit 2 ;;
esac

if [[ -t 1 ]]; then B=$'\033[1m'; G=$'\033[32m'; Y=$'\033[33m'; R=$'\033[31m'; N=$'\033[0m'
else B=; G=; Y=; R=; N=; fi
step() { echo; echo "${B}==> $*${N}"; }
ok()   { echo "${G}✔${N} $*"; }
warn() { echo "${Y}!${N} $*"; }
die()  { echo "${R}✘ $*${N}" >&2; exit 1; }

py_ok() {  # true if $1 is Python 3.MIN_PY_MINOR or newer
  "$1" -c "import sys; sys.exit(0 if sys.version_info >= (3, $MIN_PY_MINOR) else 1)" 2>/dev/null
}

setup_backend() {
  step "Backend (Python)"
  local venv="$ROOT/.venv" py=""

  if [[ -x "$venv/bin/python" ]] && py_ok "$venv/bin/python"; then
    ok "Reusing existing virtual environment (.venv)"
  else
    for cand in "${PYTHON:-}" python3.12 python3.11 python3.10 python3 python; do
      [[ -n "$cand" ]] && command -v "$cand" >/dev/null 2>&1 && py_ok "$cand" && { py="$cand"; break; }
    done
    [[ -n "$py" ]] || die "Python 3.$MIN_PY_MINOR or newer is required. Install it from https://www.python.org/downloads/ and run this script again."
    ok "Using $("$py" --version 2>&1) ($(command -v "$py"))"
    rm -rf "$venv"
    "$py" -m venv "$venv" || die "Could not create .venv. On Debian/Ubuntu: sudo apt install python3-venv"
    ok "Created virtual environment (.venv)"
  fi

  "$venv/bin/python" -m pip install --quiet --upgrade pip
  echo "Installing backend/requirements.txt (this can take a few minutes)..."
  "$venv/bin/python" -m pip install --quiet -r "$ROOT/backend/requirements.txt"
  ok "Python packages installed"

  if [[ ! -f "$ROOT/.env" ]]; then
    cp "$ROOT/.env.example" "$ROOT/.env"
    ok "Created .env from .env.example"
  else
    ok ".env already exists (left unchanged)"
  fi

  (cd "$ROOT" && "$venv/bin/python" -c "import backend.main") \
    && ok "Backend imports cleanly" \
    || die "Backend failed to import; see the error above."
}

setup_frontend() {
  step "Frontend (Node.js)"
  command -v node >/dev/null 2>&1 && command -v npm >/dev/null 2>&1 \
    || die "Node.js $MIN_NODE+ and npm are required. Install from https://nodejs.org and run this script again."
  local major
  major="$(node -p 'process.versions.node.split(".")[0]')"
  (( major >= MIN_NODE )) || die "Node.js $MIN_NODE+ is required (found $(node -v))."
  ok "Using Node $(node -v), npm $(npm -v)"

  cd "$ROOT/frontend"
  if [[ -d node_modules ]]; then
    echo "Updating frontend packages..."
    npm install --no-audit --no-fund --loglevel=error
  else
    echo "Installing frontend packages (this can take a few minutes)..."
    npm ci --no-audit --no-fund --loglevel=error
  fi
  ok "Node packages installed"
  cd "$ROOT"
}

check_llm() {
  step "AI chat provider"
  local provider
  provider="$(grep -E '^LLM_PROVIDER=' "$ROOT/.env" 2>/dev/null | tail -1 | cut -d= -f2 | tr -d '[:space:]')"
  provider="${provider:-ollama}"
  if [[ "$provider" == "ollama" ]]; then
    local model
    model="$(grep -E '^LLM_MODEL=' "$ROOT/.env" | tail -1 | cut -d= -f2 | tr -d '[:space:]')"
    if command -v ollama >/dev/null 2>&1; then
      ok "Ollama found. If you haven't yet, run: ollama pull ${model:-qwen3.5:4b}"
    else
      warn "The chat is set to use Ollama, which is not installed."
      warn "Either install it (https://ollama.com) and run: ollama pull ${model:-qwen3.5:4b}"
      warn "or set LLM_PROVIDER, LLM_MODEL and LLM_API_KEY in .env (e.g. Groq; see .env.example)."
      warn "Everything except the AI chat works without it."
    fi
  else
    grep -qE '^LLM_API_KEY=.+' "$ROOT/.env" \
      && ok "Provider '$provider' configured in .env" \
      || warn "Provider '$provider' set, but LLM_API_KEY is empty in .env."
  fi
}

echo "${B}Flame in Freefall setup${N} ($MODE)"
[[ "$MODE" == all || "$MODE" == backend ]] && { setup_backend; check_llm; }
[[ "$MODE" == all || "$MODE" == frontend ]] && setup_frontend

step "Done"
echo "Start the app:  ./dev.sh"
echo "Then open:      http://localhost:3000   (API: http://localhost:8000)"
