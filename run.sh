#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

PID_FILE="$ROOT_DIR/.fiesta.pids"

# Ensure .env exists
if [ ! -f "$ROOT_DIR/.env" ] && [ -f "$ROOT_DIR/.env.example" ]; then
  cp "$ROOT_DIR/.env.example" "$ROOT_DIR/.env"
  echo "Created .env from .env.example (edit ADMIN_PIN in .env to change the admin password)."
fi

# Load .env variables
if [ -f "$ROOT_DIR/.env" ]; then
  set -a
  # shellcheck disable=SC1091
  source "$ROOT_DIR/.env"
  set +a
fi

show_help() {
  cat <<EOF
Fiesta. — Office Friday Snacks Poll & Fun Friday Manager

Usage:
  ./run.sh            Start the entire app using Docker Compose (port 80)
  ./run.sh --local    Start backend (port 8000) & frontend (port 5173) locally
  ./run.sh --stop     Stop running local servers and Docker Compose containers
  ./run.sh --help     Show this help message

Configuration:
  Edit .env to change ADMIN_PIN, JWT_SECRET, PUBLIC_APP_URL, or DATABASE_URL.
EOF
}

stop_app() {
  if [ -f "$PID_FILE" ]; then
    while read -r pid; do
      if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
        kill "$pid" 2>/dev/null || true
      fi
    done < "$PID_FILE"
    rm -f "$PID_FILE"
    echo "Stopped local Fiesta processes."
  fi

  pkill -f "uvicorn app.main:app" 2>/dev/null || true
  pkill -f "vite.*5173" 2>/dev/null || true

  if command -v docker >/dev/null 2>&1 && [ -f "$ROOT_DIR/docker-compose.yml" ]; then
    docker compose down 2>/dev/null || true
  fi
}

start_local() {
  stop_app

  echo "Starting Fiesta backend (port 8000)..."
  cd "$ROOT_DIR/backend"
  if [ ! -d ".venv" ]; then
    python3 -m venv .venv
    .venv/bin/pip install -r requirements.txt
  fi
  PYTHONPATH=. .venv/bin/python -m app.seed
  PYTHONPATH=. .venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8000 > "$ROOT_DIR/.backend.log" 2>&1 &
  BACKEND_PID=$!

  echo "Starting Fiesta frontend (port 5173)..."
  cd "$ROOT_DIR/frontend"
  if [ ! -d "node_modules" ]; then
    npm install
  fi
  npm run dev -- --host 0.0.0.0 --port 5173 > "$ROOT_DIR/.frontend.log" 2>&1 &
  FRONTEND_PID=$!

  cd "$ROOT_DIR"
  printf "%s\n%s\n" "$BACKEND_PID" "$FRONTEND_PID" > "$PID_FILE"

  echo "Fiesta is running locally:"
  "$ROOT_DIR/scripts/show-lan-url.sh"
  echo "  Local Poll: http://localhost:5173"
  echo "  Admin:      http://localhost:5173/admin (PIN from .env: ${ADMIN_PIN:-1234})"
  echo "  Stop with:  ./run.sh --stop"
  echo ""
  echo "If your phone cannot connect, open ports 5173 & 8000 in your firewall:"
  echo "  Linux (ufw): sudo ufw allow 5173/tcp && sudo ufw allow 8000/tcp"
  echo "  Windows:     netsh advfirewall firewall add rule name=\"Fiesta\" dir=in action=allow protocol=TCP localport=5173,8000"
}

start_docker() {
  echo "Starting Fiesta with Docker Compose..."
  docker compose up -d --build
  echo "Fiesta is running via Docker Compose at ${PUBLIC_APP_URL:-http://localhost}"
  echo "  Stop with: ./run.sh --stop"
}

case "${1:-}" in
  --help|-h)
    show_help
    ;;
  --local)
    start_local
    ;;
  --stop)
    stop_app
    ;;
  "")
    start_docker
    ;;
  *)
    echo "Unknown option: $1"
    show_help
    exit 1
    ;;
esac
