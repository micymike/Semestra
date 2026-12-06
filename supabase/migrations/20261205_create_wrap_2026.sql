-- Wrap reads aggregates only; neither raw chat text nor device history is copied.
CREATE TABLE IF NOT EXISTS public.wrap_snapshots (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  snapshot jsonb NOT NULL,
  expires_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.wrap_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wrap_snapshots FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wrap_snapshots TO service_role;

-- Only the authenticated backend may supply the verified owner. No public RPC.
-- Four separate calls allow a missing source to be omitted, never a false zero.
CREATE OR REPLACE FUNCTION public.wrap_2026_source(
  p_user_id uuid, p_source text, p_start timestamptz, p_end timestamptz
) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER
SET search_path = public, pg_temp
SET statement_timeout = '5s'
AS $$
DECLARE result jsonb;
BEGIN
  IF p_start < '2025-12-31 21:00:00+00'::timestamptz
    OR p_end > '2026-12-31 21:00:00+00'::timestamptz OR p_end <= p_start THEN
    RAISE EXCEPTION 'Invalid reporting window';
  END IF;
  IF p_source = 'visits' THEN
    SELECT jsonb_build_object('count', count(DISTINCT (session_start AT TIME ZONE 'Africa/Nairobi')::date),
      'firstAt', min(session_start)) INTO result
    FROM app_sessions WHERE user_id = p_user_id AND session_start >= p_start AND session_start < p_end;
  ELSIF p_source = 'messages' THEN
    SELECT jsonb_build_object('count', count(*), 'firstAt', min(created_at)) INTO result
    FROM ai_messages WHERE user_id = p_user_id AND role = 'user'
      AND created_at >= p_start AND created_at < p_end;
  ELSIF p_source = 'notes' THEN
    SELECT jsonb_build_object('count', count(*), 'firstAt', min(uploaded_at)) INTO result
    FROM organized_notes WHERE user_id = p_user_id AND uploaded_at >= p_start AND uploaded_at < p_end;
  ELSIF p_source = 'podcasts' THEN
    SELECT jsonb_build_object('count', count(*), 'firstAt', min(created_at)) INTO result
    FROM podcasts WHERE user_id = p_user_id AND status = 'ready'
      AND created_at >= p_start AND created_at < p_end;
  ELSE
    RAISE EXCEPTION 'Unknown source';
  END IF;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.wrap_2026_source(uuid, text, timestamptz, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.wrap_2026_source(uuid, text, timestamptz, timestamptz) TO service_role;

CREATE INDEX IF NOT EXISTS idx_wrap_messages_owner_date ON public.ai_messages(user_id, created_at) WHERE role = 'user';
CREATE INDEX IF NOT EXISTS idx_wrap_notes_owner_date ON public.organized_notes(user_id, uploaded_at);
CREATE INDEX IF NOT EXISTS idx_wrap_visits_owner_date ON public.app_sessions(user_id, session_start);
