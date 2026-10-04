#!/bin/bash
set -e

echo "=== Updating Supabase .env ==="

# Backup original
cp /root/supabase/docker/.env /root/supabase/docker/.env.bak.$(date +%s)

# Update API_EXTERNAL_URL and SUPABASE_PUBLIC_URL for domain
sed -i 's|^API_EXTERNAL_URL=.*|API_EXTERNAL_URL=https://db.semestra.co.ke|' /root/supabase/docker/.env
sed -i 's|^SUPABASE_PUBLIC_URL=.*|SUPABASE_PUBLIC_URL=https://db.semestra.co.ke|' /root/supabase/docker/.env

# Update SITE_URL and ADDITIONAL_REDIRECT_URLS
sed -i 's|^SITE_URL=.*|SITE_URL=semestra://auth/callback|' /root/supabase/docker/.env
sed -i 's|^ADDITIONAL_REDIRECT_URLS=.*|ADDITIONAL_REDIRECT_URLS=semestra://auth,semestra://auth/callback,https://app.semestra.co.ke/auth/callback,https://app.semestra.co.ke/auth/reset-password,http://localhost:8081/auth/reset-password|' /root/supabase/docker/.env

# Enable Google OAuth
sed -i 's|^# GOOGLE_ENABLED=.*|GOOGLE_ENABLED=true|' /root/supabase/docker/.env
sed -i 's|^# GOOGLE_CLIENT_ID=.*|GOOGLE_CLIENT_ID=544873523154-huijc4rn2t89qmikudmn758ophivpgbu.apps.googleusercontent.com|' /root/supabase/docker/.env
sed -i 's|^# GOOGLE_SECRET=.*|GOOGLE_SECRET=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|' /root/supabase/docker/.env

# Update PROXY_DOMAIN for Caddy
sed -i 's|^PROXY_DOMAIN=.*|PROXY_DOMAIN=db.semestra.co.ke|' /root/supabase/docker/.env

# Update CERTBOT_EMAIL
sed -i 's|^CERTBOT_EMAIL=.*|CERTBOT_EMAIL=admin@semestra.co.ke|' /root/supabase/docker/.env

echo "=== .env updated ==="
grep -E 'GOOGLE_ENABLED|GOOGLE_CLIENT_ID|GOOGLE_SECRET|API_EXTERNAL_URL|SUPABASE_PUBLIC_URL|SITE_URL|ADDITIONAL_REDIRECT_URLS|PROXY_DOMAIN' /root/supabase/docker/.env

echo ""
echo "=== Updating docker-compose.yml to uncomment Google OAuth ==="

# Backup
cp /root/supabase/docker/docker-compose.yml /root/supabase/docker/docker-compose.yml.bak.$(date +%s)

# Uncomment Google OAuth lines
sed -i 's|# GOTRUE_EXTERNAL_GOOGLE_ENABLED:|GOTRUE_EXTERNAL_GOOGLE_ENABLED:|' /root/supabase/docker/docker-compose.yml
sed -i 's|# GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID:|GOTRUE_EXTERNAL_GOOGLE_CLIENT_ID:|' /root/supabase/docker/docker-compose.yml
sed -i 's|# GOTRUE_EXTERNAL_GOOGLE_SECRET:|GOTRUE_EXTERNAL_GOOGLE_SECRET:|' /root/supabase/docker/docker-compose.yml
sed -i 's|# GOTRUE_EXTERNAL_GOOGLE_REDIRECT_URI:|GOTRUE_EXTERNAL_GOOGLE_REDIRECT_URI:|' /root/supabase/docker/docker-compose.yml

echo "=== docker-compose.yml updated ==="
grep -n 'GOTRUE_EXTERNAL_GOOGLE' /root/supabase/docker/docker-compose.yml

echo ""
echo "=== Checking for Caddy override ==="
ls -la /root/supabase/docker/docker-compose.caddy.yml 2>&1 || echo "Caddy override not found"
ls -la /root/supabase/docker/docker-compose.nginx.yml 2>&1 || echo "Nginx override not found"

echo ""
echo "=== Done ==="