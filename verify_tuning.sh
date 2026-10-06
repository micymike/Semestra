#!/bin/bash
echo "=== PostgreSQL Settings ==="
docker exec supabase-db psql -U supabase_admin -d postgres -c "SHOW shared_buffers; SHOW effective_cache_size; SHOW work_mem; SHOW max_connections; SHOW max_worker_processes;"

echo ""
echo "=== Memory ==="
free -h

echo ""
echo "=== Services ==="
cd /root/supabase/docker && docker compose ps --format 'table {{.Name}}\t{{.Status}}'

echo ""
echo "=== Connection count ==="
docker exec supabase-db psql -U supabase_admin -d postgres -c "SELECT count(*) as total, state FROM pg_stat_activity GROUP BY state ORDER BY total DESC;"

echo ""
echo "=== Response time test ==="
time curl -sS -o /dev/null -w "HTTP %{http_code} | %{time_total}s" 'https://db.semestra.co.ke/rest/v1/users?select=id&limit=1' -H 'apikey: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyAgCiAgICAicm9sZSI6ICJzZXJ2aWNlX3JvbGUiLAogICAgImlzcyI6ICJzdXBhYmFzZS1kZW1vIiwKICAgICJpYXQiOiAxNjQxNzY5MjAwLAogICAgImV4cCI6IDE3OTk1MzU2MDAKfQ.DaYlNEoUrrEn2Ig7tqibS-PHK5vgusbcbo7X36XVt4Q'
echo ""