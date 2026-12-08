#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

if [ ! -f ".env" ]; then
  echo "[FAIL] .env file is missing (copy from .env.example)"
  exit 1
fi

set -a
# shellcheck disable=SC1091
source .env
set +a

check() {
  local status="$1"
  local msg="$2"
  echo "[$status] $msg"
}

[ -n "${ADMIN_PIN:-}" ] && [ "${ADMIN_PIN}" != "1234" ] && [ "${ADMIN_PIN}" != "123456" ] \
  && check "PASS" "ADMIN_PIN is set and not default" \
  || check "WARN" "ADMIN_PIN is weak or default"

[ "${#JWT_SECRET}" -ge 32 ] 2>/dev/null \
  && check "PASS" "JWT_SECRET length >= 32" \
  || check "FAIL" "JWT_SECRET missing or too short (< 32 chars)"

if [[ "${PUBLIC_APP_URL:-}" == https://* ]] && [[ ! "${PUBLIC_APP_URL:-}" =~ :[0-9]+$ ]]; then
  check "PASS" "PUBLIC_APP_URL is https:// without a port"
else
  check "WARN" "PUBLIC_APP_URL should be https://<domain> without a port"
fi

[ -n "${VAPID_PUBLIC_KEY:-}" ] && [ -n "${VAPID_PRIVATE_KEY:-}" ] \
  && check "PASS" "VAPID keys configured" \
  || check "WARN" "VAPID keys not set (Web Push disabled)"

[ -n "${DUCKDNS_TOKEN:-}" ] \
  && check "PASS" "DUCKDNS_TOKEN is set" \
  || check "WARN" "DUCKDNS_TOKEN is empty (needed for Caddy DNS-01)"
