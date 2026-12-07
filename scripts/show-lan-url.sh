#!/usr/bin/env bash
set -euo pipefail

LAN_IP=""
if command -v hostname >/dev/null 2>&1; then
  LAN_IP="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
fi
if [ -z "$LAN_IP" ] && command -v ip >/dev/null 2>&1; then
  LAN_IP="$(ip route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src") print $(i+1)}' || true)"
fi

if [ -n "$LAN_IP" ]; then
  echo "LAN IP: $LAN_IP"
  echo "Open on your phone: http://$LAN_IP:5173"
else
  echo "Could not detect LAN IP. Run 'hostname -I' or 'ip addr' to find your Wi-Fi IP."
fi
