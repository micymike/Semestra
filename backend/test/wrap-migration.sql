-- Fixtures for the disposable cluster created by test/test-wrap-migration.sh.
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE TABLE public.app_sessions (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, session_start timestamptz, session_end timestamptz, duration_seconds integer DEFAULT 0);
CREATE TABLE public.ai_messages (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, role text, created_at timestamptz);
CREATE TABLE public.organized_notes (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, uploaded_at timestamptz);
CREATE TABLE public.podcasts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, status text, created_at timestamptz);
GRANT SELECT ON public.app_sessions, public.ai_messages, public.organized_notes, public.podcasts TO service_role;
INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002');
INSERT INTO app_sessions(user_id, session_start) VALUES
  ('00000000-0000-0000-0000-000000000001', '2025-12-31 20:59:59+00'),
  ('00000000-0000-0000-0000-000000000001', '2025-12-31 21:00:00+00'),
  ('00000000-0000-0000-0000-000000000001', '2026-01-01 20:00:00+00'),
  ('00000000-0000-0000-0000-000000000001', '2026-01-01 21:00:00+00'),
  ('00000000-0000-0000-0000-000000000001', '2026-12-31 20:59:59+00'),
  ('00000000-0000-0000-0000-000000000001', '2026-12-31 21:00:00+00'),
  ('00000000-0000-0000-0000-000000000002', '2026-04-01 00:00:00+00');
INSERT INTO ai_messages(user_id, role, created_at) VALUES
  ('00000000-0000-0000-0000-000000000001', 'user', '2026-10-01'),
  ('00000000-0000-0000-0000-000000000001', 'assistant', '2026-10-01'),
  ('00000000-0000-0000-0000-000000000002', 'user', '2026-10-01');
INSERT INTO organized_notes(user_id, uploaded_at) VALUES ('00000000-0000-0000-0000-000000000001', '2026-10-01');
INSERT INTO podcasts(user_id, status, created_at) VALUES
  ('00000000-0000-0000-0000-000000000001', 'ready', '2026-10-01'),
  ('00000000-0000-0000-0000-000000000001', 'failed', '2026-10-01');
\i :migration
\i :migration
\i :migration_time
\i :migration_time
DO $$ BEGIN
  IF has_function_privilege('anon', 'public.wrap_2026_source(uuid,text,timestamp with time zone,timestamp with time zone)', 'EXECUTE')
    OR has_function_privilege('authenticated', 'public.wrap_2026_source(uuid,text,timestamp with time zone,timestamp with time zone)', 'EXECUTE') THEN
    RAISE EXCEPTION 'Aggregate RPC must not be public';
  END IF;
  IF has_table_privilege('authenticated', 'public.wrap_snapshots', 'SELECT') OR has_table_privilege('anon', 'public.wrap_snapshots', 'SELECT') THEN
    RAISE EXCEPTION 'Snapshot table must not be public';
  END IF;
END $$;
SET ROLE service_role;
DO $$
DECLARE owner uuid := '00000000-0000-0000-0000-000000000001';
  first timestamptz := '2025-12-31 21:00:00+00'; last timestamptz := '2026-12-31 21:00:00+00';
BEGIN
  IF (wrap_2026_source(owner, 'visits', first, last)->>'count')::int <> 3 THEN RAISE EXCEPTION 'Nairobi visit date/window/dedup failed'; END IF;
  IF (wrap_2026_source(owner, 'messages', first, last)->>'count')::int <> 1 THEN RAISE EXCEPTION 'Message ownership/role filter failed'; END IF;
  IF (wrap_2026_source(owner, 'notes', first, last)->>'count')::int <> 1 THEN RAISE EXCEPTION 'Notes count failed'; END IF;
  IF (wrap_2026_source(owner, 'podcasts', first, last)->>'count')::int <> 1 THEN RAISE EXCEPTION 'Ready episode filter failed'; END IF;
  IF (wrap_2026_source('00000000-0000-0000-0000-000000000002', 'notes', first, last)->>'count')::int <> 0 THEN RAISE EXCEPTION 'Empty owner isolation failed'; END IF;
  BEGIN
    PERFORM wrap_2026_source(owner, 'unknown', first, last);
    RAISE EXCEPTION 'Unknown source accepted';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'Unknown source' THEN RAISE; END IF; END;
  BEGIN
    PERFORM wrap_2026_source(owner, 'notes', '2025-01-01', last);
    RAISE EXCEPTION 'Out-of-year window accepted';
  EXCEPTION WHEN raise_exception THEN IF SQLERRM <> 'Invalid reporting window' THEN RAISE; END IF; END;
  INSERT INTO wrap_snapshots VALUES (owner, '{}', now(), now());
  DELETE FROM wrap_snapshots WHERE user_id = owner;
END $$;
RESET ROLE;
INSERT INTO app_sessions(user_id, session_start, session_end, duration_seconds) VALUES
  ('00000000-0000-0000-0000-000000000001', '2026-03-01 00:00+00', '2026-03-01 01:30+00', 5400),
  ('00000000-0000-0000-0000-000000000001', '2026-03-01 00:30+00', '2026-03-01 02:00+00', 5400),
  ('00000000-0000-0000-0000-000000000001', '2026-03-01 00:30+00', '2026-03-01 02:00+00', 5400),
  ('00000000-0000-0000-0000-000000000001', '2025-12-31 20:59:00+00', '2025-12-31 21:00:50+00', 110),
  ('00000000-0000-0000-0000-000000000001', '2026-12-31 20:59:30+00', '2026-12-31 21:01:00+00', 90),
  ('00000000-0000-0000-0000-000000000001', '2026-03-02 10:00+00', '2026-03-02 11:00+00', 1800),
  ('00000000-0000-0000-0000-000000000001', '2026-03-03 00:00+00', '2026-03-03 20:00+00', 72000),
  ('00000000-0000-0000-0000-000000000001', '2026-04-01 00:00+00', NULL, 10000),
  ('00000000-0000-0000-0000-000000000001', '2026-04-01 00:00+00', '2026-04-01 01:00+00', -100),
  ('00000000-0000-0000-0000-000000000002', '2026-03-10 00:00+00', '2026-03-10 01:00+00', 3600);
SET ROLE service_role;
DO $$ BEGIN
  IF (wrap_2026_source('00000000-0000-0000-0000-000000000001', 'appTime', '2025-12-31 21:00+00', '2026-12-31 21:00+00')->>'count')::bigint <> 52280 THEN
    RAISE EXCEPTION 'Time union/clipping/duration/12h cap failed';
  END IF;
  IF (wrap_2026_source('00000000-0000-0000-0000-000000000002', 'appTime', '2025-12-31 21:00+00', '2026-12-31 21:00+00')->>'count')::bigint <> 3600 THEN
    RAISE EXCEPTION 'Time ownership failed';
  END IF;
END $$;
RESET ROLE;
