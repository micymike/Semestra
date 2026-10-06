#!/bin/bash
echo "=== PostgreSQL Config ==="
docker exec supabase-db psql -U supabase_admin -d postgres -c "
SHOW max_connections;
SHOW shared_buffers;
SHOW work_mem;
SHOW effective_cache_size;
SHOW max_worker_processes;
"

echo ""
echo "=== Active Connections ==="
docker exec supabase-db psql -U supabase_admin -d postgres -c "
SELECT count(*) as total, state FROM pg_stat_activity GROUP BY state ORDER BY total DESC;
"

echo ""
echo "=== Pooler Config ==="
grep -E 'POOLER_DEFAULT_POOL_SIZE|POOLER_MAX_CLIENT_CONN' /root/supabase/docker/.env

echo ""
echo "=== Nginx Config ==="
grep -E 'worker_processes|worker_connections' /etc/nginx/nginx.conf

echo ""
echo "=== Backend Docker Config ==="
cat /root/Semestra/backend/docker-compose.yml | grep -E 'NODE_OPTIONS|MAX_OLD|deploy|replicas|cpus|memory|environment|SUPABASE_URL' | head -20

echo ""
echo "=== Docker Resource Limits ==="
echo "Backend:"
docker inspect semestra-backend --format='  CPU: {{.HostConfig.NanoCpus}} Memory: {{.HostConfig.Memory}}' 2>&1
echo "DB:"
docker inspect supabase-db --format='  CPU: {{.HostConfig.NanoCpus}} Memory: {{.HostConfig.Memory}}' 2>&1

echo ""
echo "=== Swap ==="
swapon --show 2>&1 || echo "  No swap configured"

echo ""
echo "=== Kernel limits ==="
ulimit -n
cat /proc/sys/net/core/somaxconn

echo ""
echo "=== Total container memory ==="
docker stats --no-stream --format '{{.Name}}: {{.MemUsage}}' 2>&1