#!/usr/bin/env bash
# Deploy the latest commit of the checked-out branch:  bash deploy/update.sh
set -euo pipefail
cd "$(dirname "$0")/.."
git pull --ff-only
docker compose -f compose.prod.yaml up -d --build --remove-orphans
docker image prune -f >/dev/null
docker compose -f compose.prod.yaml ps
