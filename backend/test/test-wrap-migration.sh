#!/usr/bin/env bash
# Creates a disposable LOCAL PostgreSQL cluster. Never connects to app databases.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PGBIN="$(pg_config --bindir)"
mkdir -p /tmp/opencode
TEST_DIR="$(mktemp -d /tmp/opencode/wrap-postgres.XXXXXX)"
cleanup() { "$PGBIN/pg_ctl" -D "$TEST_DIR/data" -m fast stop >/dev/null 2>&1 || true; }
trap cleanup EXIT
"$PGBIN/initdb" -D "$TEST_DIR/data" -A trust --no-locale >/dev/null
"$PGBIN/pg_ctl" -D "$TEST_DIR/data" -l "$TEST_DIR/server.log" -o "-k $TEST_DIR -h '' -p 55439" -w start >/dev/null
"$PGBIN/psql" -h "$TEST_DIR" -p 55439 -d postgres -v ON_ERROR_STOP=1 -v migration="$ROOT/supabase/migrations/20261205_create_wrap_2026.sql" -v migration_time="$ROOT/supabase/migrations/20261206_wrap_recorded_app_time.sql" -f "$ROOT/backend/test/wrap-migration.sql"
echo "Wrap migration assertions passed (disposable cluster: $TEST_DIR)."
