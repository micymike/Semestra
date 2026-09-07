#!/usr/bin/env bash
# deploy-pull.sh - Auto-deploy script for Semestra Backend
# Runs on VPS via systemd timer. Pulls latest code, rebuilds containers, restarts services.
set -euo pipefail

APP_DIR="/home/ubuntu/semestra-backend"
BRANCH="main"
COMPOSE_FILE="docker-compose.yml"

cd "$APP_DIR"

echo "[$(date -Is)] Deploy: starting pull from origin/$BRANCH"

# Pull latest code
git fetch origin "$BRANCH"
LOCAL=$(git rev-parse HEAD)
REMOTE=$(git rev-parse "origin/$BRANCH")

if [ "$LOCAL" = "$REMOTE" ]; then
    echo "[$(date -Is)] Deploy: already up to date ($LOCAL), skipping."
    exit 0
fi

git reset --hard "origin/$BRANCH"
echo "[$(date -Is)] Deploy: updated to $(git rev-parse --short HEAD)"

# Post-pull fixes (if needed)
# Remove Windows-only SWC binary that breaks Linux builds
rm -rf node_modules/.package-lock.json 2>/dev/null || true

# Rebuild Docker images
echo "[$(date -Is)] Deploy: building Docker images..."
docker compose -f "$COMPOSE_FILE" build --no-cache app

# Restart services
echo "[$(date -Is)] Deploy: restarting services..."
docker compose -f "$COMPOSE_FILE" up -d --force-recreate app

# Wait for health check
echo "[$(date -Is)] Deploy: waiting for health check..."
for i in $(seq 1 30); do
    if curl -sf http://127.0.0.1:3001/file-extraction/health > /dev/null 2>&1; then
        echo "[$(date -Is)] Deploy: backend is healthy!"
        exit 0
    fi
    sleep 2
done

echo "[$(date -Is)] Deploy: WARNING - health check did not pass within 60s"
docker compose -f "$COMPOSE_FILE" logs --tail=50 app
exit 1
