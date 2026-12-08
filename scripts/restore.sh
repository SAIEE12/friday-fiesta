#!/usr/bin/env bash
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "Usage: ./scripts/restore.sh <path-to-backup.db>"
  exit 1
fi

BACKUP_FILE="$1"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DB_DST="$ROOT_DIR/backend/data/fiesta.db"

echo "Stopping Fiesta before restore..."
"$ROOT_DIR/run.sh" --stop || true

if [ -f "$DB_DST" ]; then
  "$ROOT_DIR/scripts/backup.sh"
fi

cp "$BACKUP_FILE" "$DB_DST"
echo "Restored $BACKUP_FILE to $DB_DST"
