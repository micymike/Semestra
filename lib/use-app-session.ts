import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import Constants from 'expo-constants';
import { supabase } from './supabase-client';

const HEARTBEAT_INTERVAL_MS = 30_000;

function getPlatform(): string {
  if (Platform.OS === 'ios') return 'ios';
  if (Platform.OS === 'android') return 'android';
  return 'web';
}

function getAppVersion(): string {
  return Constants.expoConfig?.version || 'unknown';
}

/**
 * Tracks app usage sessions in the `app_sessions` Supabase table.
 * - On foreground: inserts a new session row.
 * - Every 30s: updates `duration_seconds` and `session_end`.
 * - On background/close: final update with end time + duration.
 *
 * Only active when a userId is provided (user is logged in).
 */
export function useAppSession(userId: string | undefined | null) {
  const sessionIdRef = useRef<string | null>(null);
  const sessionStartRef = useRef<number>(0);
  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (!userId) return;

    let isMounted = true;

    const startSession = async () => {
      try {
        const { data: session } = await supabase.auth.getSession();
        const userEmail = session.session?.user?.email ?? null;

        sessionStartRef.current = Date.now();

        const { data, error } = await supabase.from('app_sessions').insert({
          user_id: userId,
          user_email: userEmail,
          session_start: new Date().toISOString(),
          platform: getPlatform(),
          app_version: getAppVersion(),
        }).select('id').single();

        if (!error && data && isMounted) {
          sessionIdRef.current = data.id;
        }
      } catch {
        // Non-critical — don't let tracking break the app
      }
    };

    const endSession = async () => {
      const sid = sessionIdRef.current;
      if (!sid) return;

      const durationSeconds = Math.floor((Date.now() - sessionStartRef.current) / 1000);

      try {
        await supabase.from('app_sessions').update({
          session_end: new Date().toISOString(),
          duration_seconds: durationSeconds,
        }).eq('id', sid);
      } catch {
        // Non-critical
      }

      sessionIdRef.current = null;
    };

    const updateHeartbeat = async () => {
      const sid = sessionIdRef.current;
      if (!sid) return;

      const durationSeconds = Math.floor((Date.now() - sessionStartRef.current) / 1000);

      try {
        await supabase.from('app_sessions').update({
          session_end: new Date().toISOString(),
          duration_seconds: durationSeconds,
        }).eq('id', sid);
      } catch {
        // Non-critical
      }
    };

    const handleAppStateChange = (nextAppState: string) => {
      if (nextAppState === 'active') {
        if (!sessionIdRef.current) {
          startSession();
          heartbeatRef.current = setInterval(updateHeartbeat, HEARTBEAT_INTERVAL_MS);
        }
      } else {
        if (heartbeatRef.current) {
          clearInterval(heartbeatRef.current);
          heartbeatRef.current = null;
        }
        endSession();
      }
    };

    startSession();
    heartbeatRef.current = setInterval(updateHeartbeat, HEARTBEAT_INTERVAL_MS);

    const subscription = AppState.addEventListener('change', handleAppStateChange);

    return () => {
      isMounted = false;
      if (heartbeatRef.current) {
        clearInterval(heartbeatRef.current);
        heartbeatRef.current = null;
      }
      endSession();
      subscription?.remove();
    };
  }, [userId]);
}