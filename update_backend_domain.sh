#!/bin/bash
set -e

echo "=== Updating backend .env ==="

# Backup
cp /root/Semestra/backend/.env /root/Semestra/backend/.env.bak.$(date +%s)

# Update Supabase URL to use HTTPS domain
sed -i 's|^SUPABASE_URL=.*|SUPABASE_URL=https://db.semestra.co.ke|' /root/Semestra/backend/.env

# Update EXPO_PUBLIC_SUPABASE_URL
sed -i 's|^EXPO_PUBLIC_SUPABASE_URL=.*|EXPO_PUBLIC_SUPABASE_URL=https://db.semestra.co.ke|' /root/Semestra/backend/.env

echo "=== Backend .env updated ==="
grep -E 'SUPABASE_URL|EXPO_PUBLIC_SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY' /root/Semestra/backend/.env

echo ""
echo "=== Restarting backend ==="
cd /root/Semestra/backend
docker compose down 2>&1
docker compose up -d 2>&1

echo "=== Done ==="