#!/usr/bin/env bash
# Dump the database, keep 14 days on the server, and copy each dump to R2
# under backups/. Scheduled nightly by setup-server.sh; safe to run by hand.
#
# Restore:  docker compose -f compose.prod.yaml exec -T db \
#             pg_restore -U infrascan -d infrascan --clean --if-exists < backups/<file>.dump
set -euo pipefail

APP_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$APP_DIR"
set -a; . ./.env; set +a

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
file="infrascan-${stamp}.dump"
mkdir -p backups

docker compose -f compose.prod.yaml exec -T db \
  pg_dump -U "${POSTGRES_USER:-infrascan}" -d "${POSTGRES_DB:-infrascan}" --format=custom \
  > "backups/${file}"

find backups -name 'infrascan-*.dump' -mtime +14 -delete

# Streamed on stdin: the backups folder is root-only and the API image runs
# as an unprivileged user.
docker compose -f compose.prod.yaml run --rm --no-deps -T \
  api python scripts/upload_backup.py "${file}" < "backups/${file}"

echo "$(date -u +%FT%TZ) backup ${file} ($(du -h "backups/${file}" | cut -f1)) done"
