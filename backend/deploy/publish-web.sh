#!/usr/bin/env bash
# publish-web.sh - Build the /web Vite site and publish it to nginx's web root.
# Can be run manually (sudo bash deploy/publish-web.sh), from setup-vps.sh, or
# from deploy-pull.sh on every auto-deploy. Never touches the backend container.
set -euo pipefail

REPO_DIR="/root/Semestra"
WEB_DOMAIN="semestra.co.ke"
WEB_ROOT="/var/www/semestra"

echo "[$(date -Is)] Web: building static site (node container)..."
docker run --rm \
    -v "$REPO_DIR/web:/app" \
    -w /app \
    node:20-alpine \
    sh -c "npm ci --no-audit --no-fund && npm run build"

echo "[$(date -Is)] Web: publishing to $WEB_ROOT..."
mkdir -p "$WEB_ROOT"
cp -r "$REPO_DIR/web/dist/." "$WEB_ROOT/"

# Install + enable the vhost once (idempotent)
if [ ! -f /etc/nginx/sites-available/semestra-web ]; then
    cp "$REPO_DIR/backend/nginx/semestra.co.ke.conf" /etc/nginx/sites-available/semestra-web
fi
ln -sf /etc/nginx/sites-available/semestra-web /etc/nginx/sites-enabled/semestra-web

nginx -t && systemctl reload nginx
echo "[$(date -Is)] Web: published. index.html size: $(wc -c < "$WEB_ROOT/index.html") bytes"
