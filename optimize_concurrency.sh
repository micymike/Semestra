#!/bin/bash
set -e

echo "=== 1. Add swap space ==="
if ! swapon --show | grep -q swap; then
  fallocate -l 4G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
  echo "Swap created (4GB)"
else
  echo "Swap already exists"
fi
swapon --show

echo ""
echo "=== 2. Increase ulimit ==="
cat >> /etc/security/limits.conf << 'EOF'
* soft nofile 65535
* hard nofile 65535
root soft nofile 65535
root hard nofile 65535
EOF
echo "fs.file-max = 65535" >> /etc/sysctl.conf
sysctl -p 2>&1 | tail -1
echo "Ulimit updated"

echo ""
echo "=== 3. Tune Nginx ==="
sed -i 's/worker_connections 768/worker_connections 4096/' /etc/nginx/nginx.conf
nginx -t 2>&1 && systemctl reload nginx
echo "Nginx worker_connections set to 4096"

echo ""
echo "=== 4. Tune PostgreSQL ==="
# Update Supabase .env for pooler
sed -i 's|^POOLER_DEFAULT_POOL_SIZE=.*|POOLER_DEFAULT_POOL_SIZE=40|' /root/supabase/docker/.env
sed -i 's|^POOLER_MAX_CLIENT_CONN=.*|POOLER_MAX_CLIENT_CONN=200|' /root/supabase/docker/.env
echo "Pooler: pool_size=40, max_client_conn=200"

# Apply PostgreSQL settings via ALTER SYSTEM
docker exec supabase-db psql -U supabase_admin -d postgres -c "
ALTER SYSTEM SET shared_buffers = '2GB';
ALTER SYSTEM SET effective_cache_size = '4GB';
ALTER SYSTEM SET work_mem = '16MB';
ALTER SYSTEM SET max_connections = 200;
ALTER SYSTEM SET max_worker_processes = 16;
ALTER SYSTEM SET maintenance_work_mem = '256MB';
ALTER SYSTEM SET random_page_cost = 1.1;
ALTER SYSTEM SET checkpoint_completion_target = 0.9;
ALTER SYSTEM SET wal_buffers = '16MB';
"
echo "PostgreSQL settings applied"

echo ""
echo "=== 5. Restart services ==="
# Restart PostgreSQL to apply shared_buffers (requires restart)
docker restart supabase-db
echo "Waiting for DB..."
sleep 10

# Restart pooler to pick up new config
cd /root/supabase/docker
docker compose up -d pooler 2>&1

# Reload nginx
systemctl reload nginx

echo ""
echo "=== 6. Verify ==="
echo "Swap:"
swapon --show
echo ""
echo "PostgreSQL:"
docker exec supabase-db psql -U supabase_admin -d postgres -c "
SHOW shared_buffers;
SHOW effective_cache_size;
SHOW work_mem;
SHOW max_connections;
"
echo ""
echo "Nginx:"
grep worker_connections /etc/nginx/nginx.conf
echo ""
echo "Pooler:"
grep -E 'POOLER_DEFAULT_POOL_SIZE|POOLER_MAX_CLIENT_CONN' /root/supabase/docker/.env
echo ""
echo "=== Done ==="