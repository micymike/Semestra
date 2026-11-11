import { useEffect, useRef } from 'react';
import { AppState, InteractionManager } from 'react-native';
import Constants from 'expo-constants';
import { supabase } from './supabase-client';

const HEARTBEAT_INTERVAL_MS = 30_000;
const START_DELAY_MS = 1200;

function getPlatform(): string {
  // Platform.OS read via global — avoids importing Platform eagerly during
  // module init (tiny but on the cold-start path).
  const os = (globalThis as any)?.Platform?.OS as string | undefined;
  // Fall back to react-native Platform if the global shim is absent.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { Platform } = require('react-native');
    const v: string | undefined = Platform?.OS;
    if (v === 'ios') return 'ios';
    if (v === 'android') return 'android';
    if (v === 'web') return 'web';
    return v ?? 'web';
  } catch {
    return os ?? 'web';
  }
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
    // Guest path: no authed-only analytics fetch.
    if (!userId) return;

    let isMounted = true;
    let startTimer: ReturnType<typeof setTimeout> | null = null;

    const startSession = async () => {
      try {
        // NOTE: previously this called supabase.auth.getSession() to fill
        // user_email. That is an AsyncStorage read + JSON.parse of the full
        // session blob on every cold start — pure ANR cost for a nullable
        // analytics column. We insert without email (column is nullable) and
        // skip the parse. Email can be backfilled by a DB trigger if needed.
        if (!isMounted) return;
        sessionStartRef.current = Date.now();

        const { data, error } = await supabase.from('app_sessions').insert({
          user_id: userId,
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
          // Small jitter so foreground resumes don't stampede network when
          // several deferred startup tasks (OTA, push, active-course) land
          // at the same time.
          if (startTimer) clearTimeout(startTimer);
          startTimer = setTimeout(() => {
            InteractionManager.runAfterInteractions(() => {
              void startSession();
            });
          }, 250);
          if (!heartbeatRef.current) {
            heartbeatRef.current = setInterval(updateHeartbeat, HEARTBEAT_INTERVAL_MS);
          }
        }
      } else {
        if (heartbeatRef.current) {
          clearInterval(heartbeatRef.current);
          heartbeatRef.current = null;
        }
        if (startTimer) {
          clearTimeout(startTimer);
          startTimer = null;
        }
        void endSession();
      }
    };

    // Deferred until after splash / first paint so the analytics insert does
    // not compete with auth restore + OTA + active-course for fetch/bridge.
    startTimer = setTimeout(() => {
      InteractionManager.runAfterInteractions(() => {
        if (!isMounted) return;
        void startSession();
        heartbeatRef.current = setInterval(updateHeartbeat, HEARTBEAT_INTERVAL_MS);
      });
    }, START_DELAY_MS);

    const subscription = AppState.addEventListener('change', handleAppStateChange);

    return () => {
      isMounted = false;
      if (startTimer) clearTimeout(startTimer);
      if (heartbeatRef.current) {
        clearInterval(heartbeatRef.current);
        heartbeatRef.current = null;
      }
      void endSession();
      subscription?.remove();
    };
  }, [userId]);
}