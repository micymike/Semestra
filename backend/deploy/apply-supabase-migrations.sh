#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
REPO_DIR="$(cd -- "$SCRIPT_DIR/../.." && pwd)"
MIGRATIONS_DIR="$REPO_DIR/supabase/migrations"

# The VPS database predates this deploy runner. Treat the existing migration
# history through this date as already applied; only newer, versioned files are
# deployed. Use YYYYMMDD_description.sql or YYYYMMDDHHMMSS_description.sql.
BASELINE_VERSION="20261018"
SUPABASE_DB_CONTAINER="${SUPABASE_DB_CONTAINER:-supabase-db}"
SUPABASE_DB_USER="${SUPABASE_DB_USER:-postgres}"
SUPABASE_DB_NAME="${SUPABASE_DB_NAME:-postgres}"

log() {
  echo "[$(date -Is)] Migrations: $*"
}

if [[ ! -d "$MIGRATIONS_DIR" ]]; then
  echo "Migrations directory not found: $MIGRATIONS_DIR" >&2
  exit 1
fi

if [[ "$(docker inspect --format '{{.State.Running}}' "$SUPABASE_DB_CONTAINER" 2>/dev/null || true)" != "true" ]]; then
  echo "Supabase database container '$SUPABASE_DB_CONTAINER' is not running." >&2
  echo "Set SUPABASE_DB_CONTAINER if this VPS uses a different container name." >&2
  exit 1
fi

db_psql() {
  docker exec -i "$SUPABASE_DB_CONTAINER" sh -ec \
    'PGPASSWORD="${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is not set in the database container}" exec psql -X -v ON_ERROR_STOP=1 "$@"' \
    sh -U "$SUPABASE_DB_USER" -d "$SUPABASE_DB_NAME" "$@"
}

# Bootstrap the runner's bookkeeping table (idempotent). Newer Supabase
# Postgres images own schema `public` with supabase_admin and revoke CREATE
# from `postgres` — if the create fails, self-heal by granting (needs no
# password: supabase_admin connects from inside the container) and retry.
bootstrap_migration_table() {
  db_psql <<'SQL'
CREATE TABLE IF NOT EXISTS public.semestra_deployment_migrations (
  version TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
REVOKE ALL ON TABLE public.semestra_deployment_migrations FROM PUBLIC, anon, authenticated;
SQL
}

if ! bootstrap_migration_table; then
  log "postgres cannot create in schema public — granting via supabase_admin"
  docker exec -i "$SUPABASE_DB_CONTAINER" psql -X -d "$SUPABASE_DB_NAME" \
    -c "GRANT USAGE, CREATE ON SCHEMA public TO postgres;" || true
  bootstrap_migration_table
fi

# Normalize ownership: tables/views/created before this runner (by the
# dashboard, CLI, or supabase_admin) block ALTER TABLE from `postgres` with
# "must be owner of table X". Migrations run as postgres, so hand everything
# in the public schema to it. Idempotent; skipped silently when the
# container has no supabase_admin role (already-owned setups lose nothing).
docker exec -i "$SUPABASE_DB_CONTAINER" psql -X -d "$SUPABASE_DB_NAME" <<'SQL' || true
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER TABLE public.%I OWNER TO postgres', r.tablename);
  END LOOP;
  FOR r IN SELECT sequencename FROM pg_sequences WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER SEQUENCE public.%I OWNER TO postgres', r.sequencename);
  END LOOP;
  FOR r IN SELECT viewname FROM pg_views WHERE schemaname = 'public' LOOP
    EXECUTE format('ALTER VIEW public.%I OWNER TO postgres', r.viewname);
  END LOOP;
END $$;
SQL

shopt -s nullglob
for migration_file in "$MIGRATIONS_DIR"/*.sql; do
  filename="${migration_file##*/}"
  version="${filename%.sql}"

  if [[ ! "$version" =~ ^([0-9]{8,14})_[A-Za-z0-9_-]+$ ]]; then
    log "Skipping unversioned migration filename: $filename"
    continue
  fi

  version_prefix="${BASH_REMATCH[1]}"
  if [[ "$version_prefix" < "$BASELINE_VERSION" || "$version_prefix" == "$BASELINE_VERSION" ]]; then
    continue
  fi

  already_applied="$(db_psql -Atqc "SELECT 1 FROM public.semestra_deployment_migrations WHERE version = '$version'")"
  if [[ "$already_applied" == "1" ]]; then
    continue
  fi

  log "Applying $filename"
  if {
    cat "$migration_file"
    printf "\nINSERT INTO public.semestra_deployment_migrations (version) VALUES ('%s');\n" "$version"
  } | db_psql --single-transaction; then
    log "Applied $filename"
  else
    echo "Failed to apply migration: $filename" >&2
    exit 1
  fi
done
