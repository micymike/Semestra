#!/usr/bin/env bash
# publish-webapp.sh - Build the Expo/React Native Web app and publish it to nginx's web root.
# Can be run manually (sudo bash deploy/publish-webapp.sh), from setup-vps.sh, or
# from deploy-pull.sh on every auto-deploy.
#
# Isolated by design: it never touches the backend container, the API vhost, or
# the marketing site at /var/www/semestra.
set -euo pipefail

REPO_DIR="/root/Semestra"
APP_DOMAIN="app.semestra.co.ke"
WEB_ROOT="/var/www/semestra-app"
VHOST="semestra-app"
# Must match the "packageManager" field in package.json, otherwise pnpm tries
# to rewrite that field during install and dies under --frozen-lockfile.
PNPM_VERSION="12.3.4"

echo "[$(date -Is)] WebApp: building Expo web export (node container)..."

# The export bakes EXPO_PUBLIC_* straight into the bundle, so the root .env has
# to carry the Supabase keys. Fail loudly rather than publishing a bundle with
# undefined credentials.
if [ ! -f "$REPO_DIR/.env" ]; then
    echo "[$(date -Is)] WebApp: ERROR - $REPO_DIR/.env is missing."
    echo "  Create it from .env.example and fill in EXPO_PUBLIC_SUPABASE_URL,"
    echo "  EXPO_PUBLIC_SUPABASE_ANON_KEY and the EXPO_PUBLIC_R2_* values."
    exit 1
fi

# setup-vps.sh seeds .env from the template; publishing that would ship a bundle
# pointing at a non-existent Supabase project.
if grep -q "your-project.supabase.co" "$REPO_DIR/.env"; then
    echo "[$(date -Is)] WebApp: ERROR - $REPO_DIR/.env still has the placeholder Supabase URL."
    exit 1
fi

# lib/baas-service.ts throws at import time without this, so a bundle built
# without it crashes the moment the Vault is opened.
if ! grep -q "^EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY=..*" "$REPO_DIR/.env"; then
    echo "[$(date -Is)] WebApp: ERROR - EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY is not set in .env"
    echo "  The Vault throws on load without it."
    exit 1
fi

# node:22-bookworm (glibc) rather than Alpine: several Expo build deps ship
# prebuilt glibc binaries and fail to install on musl.
#
# pnpm-lock.yaml is gitignored in this repo, so a fresh checkout has no lockfile
# and --frozen-lockfile aborts with ERR_PNPM_FROZEN_LOCKFILE_WITH_OUTDATED_LOCKFILE.
# Fall back to a regular install instead of failing the whole publish.
LOCK_FLAG="--frozen-lockfile"
if [ ! -f "$REPO_DIR/pnpm-lock.yaml" ]; then
    LOCK_FLAG=""
    echo "[$(date -Is)] WebApp: WARNING - pnpm-lock.yaml missing, installing without --frozen-lockfile."
fi

docker run --rm \
    -v "$REPO_DIR:/app" \
    -w /app \
    -e CI=1 \
    -e EXPO_NO_TELEMETRY=1 \
    node:22-bookworm \
    sh -c "npm install -g pnpm@${PNPM_VERSION} >/dev/null 2>&1 && \
           pnpm install ${LOCK_FLAG} --prefer-offline && \
           npx expo export -p web"

if [ ! -f "$REPO_DIR/dist/index.html" ]; then
    echo "[$(date -Is)] WebApp: ERROR - export produced no dist/index.html"
    exit 1
fi

echo "[$(date -Is)] WebApp: publishing to $WEB_ROOT..."
mkdir -p "$WEB_ROOT"
# Clear the previous build so removed chunks don't linger.
find "$WEB_ROOT" -mindepth 1 -maxdepth 1 -exec rm -rf {} +
cp -r "$REPO_DIR/dist/." "$WEB_ROOT/"

# Expo's web export bundles @expo/vector-icons fonts under a deeply-nested
# .pnpm path, but the JS bundle references them at /vendor/…/Fonts/.
# Create a symlink so nginx can serve them at the expected URL.
VENDOR_FONTS_SRC=$(find "$WEB_ROOT/assets" -path '*/react-native-vector-icons/Fonts' -type d 2>/dev/null | head -1)
if [ -n "$VENDOR_FONTS_SRC" ]; then
    mkdir -p "$WEB_ROOT/vendor/react-native-vector-icons"
    ln -sfn "$VENDOR_FONTS_SRC" "$WEB_ROOT/vendor/react-native-vector-icons/Fonts"
    echo "[$(date -Is)] WebApp: linked vendor fonts → $VENDOR_FONTS_SRC"
fi

# Install + enable the vhost once (idempotent)
if [ ! -f "/etc/nginx/sites-available/$VHOST" ]; then
    cp "$REPO_DIR/backend/nginx/$APP_DOMAIN.conf" "/etc/nginx/sites-available/$VHOST"
fi
ln -sf "/etc/nginx/sites-available/$VHOST" "/etc/nginx/sites-enabled/$VHOST"

nginx -t && systemctl reload nginx
echo "[$(date -Is)] WebApp: published. index.html: $(wc -c < "$WEB_ROOT/index.html") bytes"
