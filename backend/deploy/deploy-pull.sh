#!/usr/bin/env bash
# deploy-pull.sh - Auto-deploy script for Semestra Backend
# Runs on VPS via systemd timer. Pulls latest code, rebuilds containers, restarts services.
set -euo pipefail

REPO_DIR="/root/Semestra"
APP_DIR="/root/Semestra/backend"
BRANCH="main"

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

# Rebuild Docker images
echo "[$(date -Is)] Deploy: building Docker images..."
docker compose build --no-cache app

# Restart services
echo "[$(date -Is)] Deploy: restarting services..."
docker compose up -d --force-recreate app

# Build and publish the static web app (terms/privacy/marketing) to nginx.
# Runs in a subshell and must never fail the backend deploy — web issues are
# reported as warnings only.
publish_web() {
    if [ ! -d "$REPO_DIR/web" ]; then
        echo "[$(date -Is)] Web: no web/ directory found, skipping web deploy."
        return 0
    fi

    echo "[$(date -Is)] Web: building static site (node container)..."
    docker run --rm \
        -v "$REPO_DIR/web:/app" \
        -w /app \
        node:20-alpine \
        sh -c "npm ci --no-audit --no-fund && npm run build"

    echo "[$(date -Is)] Web: publishing to /var/www/semestra..."
    mkdir -p /var/www/semestra
    cp -r "$REPO_DIR/web/dist/." /var/www/semestra/

    # Install + enable the vhost once (idempotent)
    if [ ! -f /etc/nginx/sites-available/semestra-web ]; then
        cp "$REPO_DIR/backend/nginx/semestra.co.ke.conf" /etc/nginx/sites-available/semestra-web
    fi
    ln -sf /etc/nginx/sites-available/semestra-web /etc/nginx/sites-enabled/semestra-web

    nginx -t && systemctl reload nginx
    echo "[$(date -Is)] Web: published and nginx reloaded."
}

# Wait for health check
echo "[$(date -Is)] Deploy: waiting for health check..."
for i in $(seq 1 30); do
    if curl -sf http://127.0.0.1:3001/file-extraction/health > /dev/null 2>&1; then
        echo "[$(date -Is)] Deploy: backend is healthy!"
        (publish_web) || echo "[$(date -Is)] Web: WARNING - web publish failed (backend unaffected)."
        exit 0
    fi
    sleep 2
done

echo "[$(date -Is)] Deploy: WARNING - health check did not pass within 60s"
docker compose logs --tail=50 app
exit 1
