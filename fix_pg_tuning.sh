#!/bin/bash
set -e

echo "=== Applying PostgreSQL settings ==="
docker exec supabase-db psql -U supabase_admin -d postgres -c "ALTER SYSTEM SET shared_buffers = '2GB';"
docker exec supabase-db psql -U supabase_admin -d postgres -c "ALTER SYSTEM SET effective_cache_size = '4GB';"
docker exec supabase-db psql -U supabase_admin -d postgres -c "ALTER SYSTEM SET work_mem = '16MB';"
docker exec supabase-db psql -U supabase_admin -d postgres -c "ALTER SYSTEM SET max_connections = 200;"
docker exec supabase-db psql -U supabase_admin -d postgres -c "ALTER SYSTEM SET max_worker_processes = 16;"
docker exec supabase-db psql -U supabase_admin -d postgres -c "ALTER SYSTEM SET maintenance_work_mem = '256MB';"
docker exec supabase-db psql -U supabase_admin -d postgres -c "ALTER SYSTEM SET random_page_cost = 1.1;"
docker exec supabase-db psql -U supabase_admin -d postgres -c "ALTER SYSTEM SET checkpoint_completion_target = 0.9;"
docker exec supabase-db psql -U supabase_admin -d postgres -c "ALTER SYSTEM SET wal_buffers = '16MB';"

echo "Settings applied. Restarting PostgreSQL..."
docker restart supabase-db
echo "Waiting for DB to be ready..."
sleep 15

echo ""
echo "=== Restarting dependent services ==="
cd /root/supabase/docker
docker compose up -d pooler auth rest storage realtime 2>&1

echo ""
echo "=== Verify ==="
docker exec supabase-db psql -U supabase_admin -d postgres -c "
SHOW shared_buffers;
SHOW effective_cache_size;
SHOW work_mem;
SHOW max_connections;
SHOW max_worker_processes;
SHOW maintenance_work_mem;
"

echo ""
echo "=== Memory after tuning ==="
free -h
echo ""
docker stats --no-stream --format 'table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}' 2>&1

echo ""
echo "=== Done ==="