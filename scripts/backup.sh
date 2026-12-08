#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="$ROOT_DIR/backups"
mkdir -p "$BACKUP_DIR"

STAMP="$(date +%Y%m%d_%H%M%S)"
DB_SRC="$ROOT_DIR/backend/data/fiesta.db"
DB_DST="$BACKUP_DIR/fiesta_$STAMP.db"

if [ -f "$DB_SRC" ]; then
  "$ROOT_DIR/backend/.venv/bin/python" -c "
import sqlite3
src = sqlite3.connect('$DB_SRC')
dst = sqlite3.connect('$DB_DST')
src.backup(dst)
dst.close()
src.close()
"
  echo "Consistent online SQLite backup saved to $DB_DST"
fi

# Keep last 14 backups
ls -1t "$BACKUP_DIR"/fiesta_*.db 2>/dev/null | tail -n +15 | xargs -r rm -f
