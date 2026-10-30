#!/usr/bin/env bash
# deploy-pull.sh - Auto-deploy script for Semestra Backend
# Runs on VPS via systemd timer. Pulls latest code, rebuilds containers, restarts services.
set -euo pipefail

REPO_DIR="/root/Semestra"
APP_DIR="/root/Semestra/backend"
BRANCH="prod"

cd "$APP_DIR"

echo "[$(date -Is)] Deploy: starting pull from origin/$BRANCH"

# Pull latest code
git fetch origin "$BRANCH"
LOCAL=$(git rev-parse HEAD)
REMOTE=$(git rev-parse "origin/$BRANCH")

if [ "$LOCAL" != "$REMOTE" ]; then
    git reset --hard "origin/$BRANCH"
    echo "[$(date -Is)] Deploy: updated to $(git rev-parse --short HEAD)"
    DEPLOY_NEEDED=1
else
    echo "[$(date -Is)] Deploy: code already up to date ($LOCAL)"
    DEPLOY_NEEDED=0
fi

# Run migrations even when code is up to date so a previous migration failure
# can be retried on the next timer run.
echo "[$(date -Is)] Deploy: applying pending Supabase migrations..."
bash "$APP_DIR/deploy/apply-supabase-migrations.sh"

if [ "$DEPLOY_NEEDED" -eq 0 ]; then
    echo "[$(date -Is)] Deploy: no application changes to publish."
    exit 0
fi

# Rebuild Docker images
echo "[$(date -Is)] Deploy: building Docker images..."
docker compose build --no-cache app

# Restart services
echo "[$(date -Is)] Deploy: restarting services..."
docker compose up -d --force-recreate app

# Build and publish the static web app (terms/privacy/marketing) to nginx.
# Runs in a subshell and must never fail the backend deploy — web issues are
# reported as warnings only. Shared logic lives in publish-web.sh.
publish_web() {
    bash "$APP_DIR/deploy/publish-web.sh"
}

# Build and publish the Expo web app to app.semestra.co.ke. Same rule: a web
# failure must never fail the backend deploy. Logic lives in publish-webapp.sh.
publish_webapp() {
    bash "$APP_DIR/deploy/publish-webapp.sh"
}

# Wait for health check
echo "[$(date -Is)] Deploy: waiting for health check..."
for i in $(seq 1 30); do
    if curl -sf http://127.0.0.1:3001/file-extraction/health > /dev/null 2>&1; then
        echo "[$(date -Is)] Deploy: backend is healthy!"
        (publish_web) || echo "[$(date -Is)] Web: WARNING - web publish failed (backend unaffected)."
        (publish_webapp) || echo "[$(date -Is)] WebApp: WARNING - webapp publish failed (backend unaffected)."
        exit 0
    fi
    sleep 2
done

echo "[$(date -Is)] Deploy: WARNING - health check did not pass within 60s"
docker compose logs --tail=50 app
exit 1
