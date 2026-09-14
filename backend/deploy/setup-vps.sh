#!/usr/bin/env bash
# setup-vps.sh - One-time VPS bootstrap for Semestra Backend
# Target: Ubuntu VPS (root user)
# Domain: api.semestra.co.ke
set -euo pipefail

REPO_DIR="/root/Semestra"
APP_DIR="/root/Semestra/backend"
DOMAIN="api.semestra.co.ke"
WEB_DOMAIN="semestra.co.ke"
WEB_ROOT="/var/www/semestra"
APP_DOMAIN="app.semestra.co.ke"
APP_VHOST="semestra-app"
APP_WEB_ROOT="/var/www/semestra-app"

echo "=== Semestra VPS Setup ==="
echo "Repo dir: $REPO_DIR"
echo "App dir:  $APP_DIR"
echo "API:      $DOMAIN"
echo "Web:      $WEB_DOMAIN"
echo "Web app:  $APP_DOMAIN"
echo ""

# --- Step 1: Verify repo exists ---
if [ ! -d "$REPO_DIR/.git" ]; then
    echo "ERROR: Repository not found at $REPO_DIR"
    echo "Clone it first: git clone https://github.com/micymike/Semestra.git /root/Semestra"
    exit 1
fi
echo "[1/6] Repository found at $REPO_DIR"

# --- Step 2: Install Docker (if needed) ---
if ! command -v docker &> /dev/null; then
    echo "[2/6] Installing Docker..."
    curl -fsSL https://get.docker.com | sh
    echo "Docker installed."
else
    echo "[2/6] Docker already installed: $(docker --version)"
fi

# Verify Docker Compose (v2 plugin)
if ! docker compose version &> /dev/null; then
    echo "Installing Docker Compose plugin..."
    apt-get update && apt-get install -y docker-compose-plugin
fi

# --- Step 3: Install nginx + certbot ---
if ! command -v nginx &> /dev/null; then
    echo "[3/6] Installing nginx + certbot..."
    apt-get update && apt-get install -y nginx certbot python3-certbot-nginx
else
    echo "[3/6] nginx already installed"
fi

# --- Step 4: Configure nginx ---
echo "[4/6] Configuring nginx for $DOMAIN..."
cp "$APP_DIR/nginx/$DOMAIN.conf" "/etc/nginx/sites-available/$DOMAIN"
ln -sf "/etc/nginx/sites-available/$DOMAIN" "/etc/nginx/sites-enabled/$DOMAIN"
rm -f /etc/nginx/sites-enabled/default

# Web site vhost (semestra.co.ke) — served from /var/www/semestra, populated by deploy-pull.sh
echo "[4/6] Configuring nginx for $WEB_DOMAIN (static web)..."
cp "$APP_DIR/nginx/$WEB_DOMAIN.conf" "/etc/nginx/sites-available/$WEB_DOMAIN"
ln -sf "/etc/nginx/sites-available/$WEB_DOMAIN" "/etc/nginx/sites-enabled/$WEB_DOMAIN"
mkdir -p "$WEB_ROOT"
if [ ! -f "$WEB_ROOT/index.html" ]; then
    echo "Site not published yet." > "$WEB_ROOT/index.html"
fi

# Web app vhost (app.semestra.co.ke) — served from /var/www/semestra-app, populated
# by deploy/publish-webapp.sh. Uses the same vhost name that script expects, so
# re-running either one won't create a duplicate server block.
echo "[4/6] Configuring nginx for $APP_DOMAIN (web app)..."
cp "$APP_DIR/nginx/$APP_DOMAIN.conf" "/etc/nginx/sites-available/$APP_VHOST"
ln -sf "/etc/nginx/sites-available/$APP_VHOST" "/etc/nginx/sites-enabled/$APP_VHOST"
mkdir -p "$APP_WEB_ROOT"
if [ ! -f "$APP_WEB_ROOT/index.html" ]; then
    echo "Web app not published yet." > "$APP_WEB_ROOT/index.html"
fi

nginx -t && systemctl reload nginx

# --- Step 5: Set up .env ---
if [ ! -f "$APP_DIR/.env" ]; then
    echo "[5/6] Creating .env from template..."
    cp "$APP_DIR/deploy/.env.example" "$APP_DIR/.env"
    echo ""
    echo "  >>> EDIT $APP_DIR/.env with your production values <<<"
    echo "  >>> Then re-run this script to finish setup <<<"
    echo ""
    exit 0
else
    echo "[5/6] .env exists, building and starting services..."
fi

# The web app build bakes EXPO_PUBLIC_* values into the bundle at export time,
# so the repo-root .env has to exist alongside the backend's.
if [ ! -f "$REPO_DIR/.env" ]; then
    echo "[5/6] Creating repo-root .env from template (required by the web app build)..."
    cp "$REPO_DIR/.env.example" "$REPO_DIR/.env"
    echo ""
    echo "  >>> EDIT $REPO_DIR/.env with the real EXPO_PUBLIC_SUPABASE_URL and <<<"
    echo "  >>> EXPO_PUBLIC_SUPABASE_ANON_KEY, or the web app build will fail. <<<"
    echo ""
fi

# --- Step 6: Build and start ---
echo "[6/6] Building and starting services..."
cd "$APP_DIR"
docker compose build --no-cache
docker compose up -d

# Publish the web site now (non-fatal) so semestra.co.ke is never left as a
# "Site not published yet." placeholder.
echo ""
echo "=== Publishing web site ==="
(bash "$APP_DIR/deploy/publish-web.sh") || {
    echo "Web publish failed. Retry later with:"
    echo "  bash $APP_DIR/deploy/publish-web.sh"
}

# Same for the web app, so app.semestra.co.ke is never a placeholder either.
echo ""
echo "=== Publishing web app ==="
(bash "$APP_DIR/deploy/publish-webapp.sh") || {
    echo "Web app publish failed. Retry later with:"
    echo "  bash $APP_DIR/deploy/publish-webapp.sh"
}

# --- Step 7: TLS certificates ---
echo ""
echo "=== Requesting TLS certificate for $DOMAIN ==="
certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --email "admin@semestra.co.ke" || {
    echo "Certbot failed for $DOMAIN. You can retry later with:"
    echo "  certbot --nginx -d $DOMAIN"
}

echo ""
echo "=== Requesting TLS certificate for $WEB_DOMAIN ==="
echo "(Only succeeds once DNS for $WEB_DOMAIN points at this server.)"
certbot --nginx -d "$WEB_DOMAIN" -d "www.$WEB_DOMAIN" --non-interactive --agree-tos --email "admin@semestra.co.ke" || {
    echo "Certbot failed for $WEB_DOMAIN (DNS may not point here yet). Retry later with:"
    echo "  certbot --nginx -d $WEB_DOMAIN -d www.$WEB_DOMAIN"
}

echo ""
echo "=== Requesting TLS certificate for $APP_DOMAIN ==="
echo "(Only succeeds once DNS for $APP_DOMAIN points at this server.)"
certbot --nginx -d "$APP_DOMAIN" --non-interactive --agree-tos --email "admin@semestra.co.ke" || {
    echo "Certbot failed for $APP_DOMAIN (DNS may not point here yet). Retry later with:"
    echo "  certbot --nginx -d $APP_DOMAIN"
}

# --- Step 8: Install systemd auto-deploy timer ---
echo ""
echo "=== Installing auto-deploy systemd timer ==="
cp "$APP_DIR/deploy/deploy-pull.service" /etc/systemd/system/
cp "$APP_DIR/deploy/deploy-pull.timer" /etc/systemd/system/
systemctl daemon-reload
systemctl enable deploy-pull.timer
systemctl start deploy-pull.timer

echo ""
echo "=== Setup complete! ==="
echo "Backend:  https://$DOMAIN"
echo "Health:   https://$DOMAIN/file-extraction/health"
echo "Swagger:  https://$DOMAIN/api"
echo "Web:      https://$WEB_DOMAIN  (marketing/legal site)"
echo "Web app:  https://$APP_DOMAIN  (installable PWA)"
echo ""
echo "Timer status: systemctl status deploy-pull.timer"
echo "Logs:         docker compose logs -f"
echo "Deploy logs:  journalctl -u deploy-pull.service -f"
