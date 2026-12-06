-- Extend the previously deployed RPC without rewriting migration history.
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
  IF p_source = 'appTime' THEN
    -- Bound to the last recorded heartbeat and recorded duration; do not fill
    -- abandoned sessions to NOW(). Merge overlapping devices/tabs so they
    -- cannot double-count app time. Cap stale single sessions at 12 hours.
    WITH clipped AS (
      SELECT greatest(session_start, p_start) AS began,
        least(session_end, session_start + duration_seconds * interval '1 second',
          session_start + interval '12 hours', p_end) AS ended
      FROM app_sessions
      WHERE user_id = p_user_id AND duration_seconds > 0
        AND isfinite(session_start) AND isfinite(session_end)
        AND session_start < p_end AND session_end > p_start
    ), ranges AS (
      SELECT range_agg(tstzrange(began, ended, '[)')) AS spans FROM clipped WHERE ended > began
    ), merged AS (
      SELECT unnest(spans) AS span FROM ranges
    )
    SELECT jsonb_build_object('count', coalesce(floor(sum(extract(epoch FROM upper(span) - lower(span)))), 0),
      'firstAt', min(lower(span))) INTO result FROM merged;
  ELSIF p_source = 'visits' THEN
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

