#!/usr/bin/env bash
# setup-vps.sh - One-time VPS bootstrap for Semestra Backend
# Target: Ubuntu VPS, deploy as user ubuntu
# Domain: api.semestra.co.ke
set -euo pipefail

APP_DIR="/home/ubuntu/semestra-backend"
DOMAIN="api.semestra.co.ke"
REPO_URL="https://github.com/your-org/semestra.git"  # UPDATE THIS

echo "=== Semestra Backend VPS Setup ==="
echo "This script will:"
echo "  1. Clone the repo (if not present)"
echo "  2. Install Docker & Docker Compose (if needed)"
echo "  3. Install nginx + certbot"
echo "  4. Configure nginx for $DOMAIN"
echo "  5. Build and start the backend"
echo "  6. Install the auto-deploy systemd timer"
echo ""

# --- Step 1: Clone repo ---
if [ ! -d "$APP_DIR/.git" ]; then
    echo "[1/6] Cloning repository..."
    git clone "$REPO_URL" "$APP_DIR"
else
    echo "[1/6] Repository already exists at $APP_DIR"
fi
cd "$APP_DIR"

# --- Step 2: Install Docker (if needed) ---
if ! command -v docker &> /dev/null; then
    echo "[2/6] Installing Docker..."
    curl -fsSL https://get.docker.com | sudo sh
    sudo usermod -aG docker ubuntu
    echo "Docker installed. You may need to log out and back in for group changes."
else
    echo "[2/6] Docker already installed"
fi

# Verify Docker Compose (v2 plugin)
if ! docker compose version &> /dev/null; then
    echo "Installing Docker Compose plugin..."
    sudo apt-get update && sudo apt-get install -y docker-compose-plugin
fi

# --- Step 3: Install nginx + certbot ---
if ! command -v nginx &> /dev/null; then
    echo "[3/6] Installing nginx + certbot..."
    sudo apt-get update && sudo apt-get install -y nginx certbot python3-certbot-nginx
else
    echo "[3/6] nginx already installed"
fi

# --- Step 4: Configure nginx ---
echo "[4/6] Configuring nginx for $DOMAIN..."
sudo cp "$APP_DIR/nginx/$DOMAIN.conf" "/etc/nginx/sites-available/$DOMAIN"
sudo ln -sf "/etc/nginx/sites-available/$DOMAIN" "/etc/nginx/sites-enabled/$DOMAIN"
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx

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

# --- Step 6: Build and start ---
echo "[6/6] Building and starting services..."
cd "$APP_DIR"
docker compose build --no-cache
docker compose up -d

# Run migrations if needed (uncomment if applicable)
# docker compose run --rm migrate

# --- Step 7: TLS certificate ---
echo ""
echo "=== Requesting TLS certificate for $DOMAIN ==="
sudo certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --email "admin@semestra.co.ke" || {
    echo "Certbot failed. You can retry later with:"
    echo "  sudo certbot --nginx -d $DOMAIN"
}

# --- Step 8: Install systemd auto-deploy timer ---
echo ""
echo "=== Installing auto-deploy systemd timer ==="
sudo cp "$APP_DIR/deploy/deploy-pull.service" /etc/systemd/system/
sudo cp "$APP_DIR/deploy/deploy-pull.timer" /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable deploy-pull.timer
sudo systemctl start deploy-pull.timer

echo ""
echo "=== Setup complete! ==="
echo "Backend:  http://$DOMAIN"
echo "Health:   http://$DOMAIN/file-extraction/health"
echo "Swagger:  http://$DOMAIN/api"
echo ""
echo "Timer status: systemctl status deploy-pull.timer"
echo "Logs:         docker compose logs -f"
echo "Deploy logs:  journalctl -u deploy-pull.service -f"
