import { LAST_FATAL_KEY } from '@/lib/global-error-handler';
import SplashScreen from '@/components/splash-screen';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { AuthProvider, useAuth } from '@/contexts/auth-context';
import { NetworkProvider } from '@/contexts/network-context';
import { useNotificationHandler } from '@/hooks/use-notification-handler';
import { initNotificationHandler } from '@/lib/notification-service';
import { useAppSession } from '@/lib/use-app-session';

import { ThemeProvider as NavigationThemeProvider } from '@react-navigation/native';
import { ThemeProvider as AppThemeProvider, useTheme } from '@/contexts/theme-context';
import { ActiveCourseProvider } from '@/contexts/active-course-context';
import { Stack } from 'expo-router';
import * as ExpoSplashScreen from 'expo-splash-screen';
import * as Updates from 'expo-updates';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Alert, AppState, InteractionManager } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import { getLastBootReport, recordBoot } from '@/lib/boot-diagnostics';
import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import * as Font from 'expo-font';
import Snowfall from '@/components/christmas/snowfall';
import { CollaborativeStudyProvider } from '@/contexts/collaborative-study-context';

// Silence verbose console logs in production — keep warn/error for diagnostics.
if (!__DEV__) {
  const noop = () => {};
  console.log = noop;
  console.debug = noop;
  console.info = noop;
}

// Keep the native splash screen visible while we initialize the app.
// preventAutoHideAsync returns a promise; an unhandled rejection here
// (e.g. called after hide on OTA reload) surfaces via reportException as
// a crash, so it is explicitly caught.
ExpoSplashScreen.preventAutoHideAsync().catch(() => {});

// Install the notification handler synchronously so a tap that launches the
// app from a killed state still alerts. Must live at module scope: deferring
// it to after splash hides meant the first tap after cold start was lost.
try {
  initNotificationHandler();
} catch {
  // ignore — handler installation is best-effort at this point
}

function AppContent() {
  const { loading, user } = useAuth();
  const { navigationTheme, isDark } = useTheme();
  const [appReady, setAppReady] = useState(false);
  const [showCustomSplash, setShowCustomSplash] = useState(true);
  const otaAttemptedRef = useRef(false);
  const nonCriticalStartedRef = useRef(false);
  // One-shot splash gate refs — anchored to first mount, never reset.
  const splashStartRef = useRef(Date.now());
  const splashDismissedRef = useRef(false);
  const nativeHiddenRef = useRef(false);
  const splashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Mirrors latest loading so the armed dismiss timer can recheck at fire
  // time (deep-link exchange flips loading true after INITIAL_SESSION false).
  const loadingRef = useRef(loading);
  loadingRef.current = loading;

  // Icon fonts load after the first frame so glyph parsing does not compete
  // with auth restore for the JS thread. Icons pop in if they arrive late —
  // deliberate ANR tradeoff.
  useEffect(() => {
    const t = setTimeout(() => {
      Font.loadAsync({ ...Ionicons.font, ...MaterialIcons.font }).catch(() => {});
    }, 400);
    return () => clearTimeout(t);
  }, []);

  // Crash-catcher readout: if the previous run died on a JS fatal, the
  // global handler persisted it — show it once so the exact error can be
  // copied instead of described as "the app closed". No stored fatal after
  // a crash + reopen means it was NOT a JS fatal (native / process death).
  // Also records the boot for Settings → About diagnostics (boot counter
  // + picker-trip correlation: proves whether picker returns reboot us).
  useEffect(() => {
    recordBoot().catch(() => {});
    if (__DEV__) return; // dev already shows the redbox for the same error.
    let cancelled = false;
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(LAST_FATAL_KEY);
        if (!raw || cancelled) return;
        await AsyncStorage.removeItem(LAST_FATAL_KEY);
        if (cancelled) return;
        let parsed: { message?: string; stack?: string; time?: number } = {};
        try { parsed = JSON.parse(raw); } catch { parsed = { message: raw.slice(0, 500) }; }
        if (parsed.time && Date.now() - parsed.time > 7 * 24 * 3600 * 1000) return; // stale
        const body = `${parsed.message || 'Unknown error'}\n\n${(parsed.stack || '').slice(0, 800)}`.trim();
        Alert.alert('The app crashed last time 😅', body, [
          {
            text: 'Copy',
            onPress: () => { Clipboard.setStringAsync(body).catch(() => {}); },
          },
          { text: 'Dismiss', style: 'cancel' },
        ]);
      } catch {
        // Readout must never break boot.
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Notification handler is deferred until after splash — the hook itself
  // also defers listener registration until after interactions.
  useNotificationHandler(user, { enabled: appReady });

  // App-session tracking is deferred by its own START_DELAY_MS; do not call
  // it until the splash has hidden so its insert never lands on the critical
  // path. Guests (no user) are a no-op inside the hook.
  useAppSession(appReady ? user?.id : null);

  // 1. OTA updates — NON-BLOCKING. The old code held the splash (and the
  // native hideAsync) until checkForUpdateAsync + fetchUpdateAsync finished,
  // which on slow mobile data routinely exceeds the 5s Play ANR budget.
  // Now: hide splash on auth only, then check for an update after first
  // paint + idle. Behavior preserved (update still applies via reloadAsync),
  // just never on the cold-start critical path.
  useEffect(() => {
    if (__DEV__) return;
    if (!appReady) return;
    if (otaAttemptedRef.current) return;

    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let appStateSub: { remove: () => void } | null = null;
    let hasPendingUpdate = false;
    // A return from background in under this long is a transient trip
    // (picker/camera/permission dialog), not the user leaving — never
    // reload for those or the pick dies and the tab resets.
    const TRANSIENT_BACKGROUND_MS = 60_000;
    let backgroundedAt: number | null = null;

    const scheduleBackgroundReload = () => {
      // Never reloadAsync() mid-session. Opening the gallery / camera /
      // file picker backgrounds the app for a few seconds — reloading then
      // nukes the pick and drops the user on the default tab (white flash
      // → Study Hub). So only reload after a REAL absence: quick returns
      // (< 60s: picker, permission dialog, call) keep the listener armed
      // instead of firing. A fetched update also applies on the next cold
      // boot regardless, so skipping is always safe.
      appStateSub?.remove();
      appStateSub = AppState.addEventListener('change', (nextState) => {
        if (!hasPendingUpdate || cancelled) return;
        if (nextState === 'background' || nextState === 'inactive') {
          if (backgroundedAt === null) backgroundedAt = Date.now();
          return;
        }
        if (nextState === 'active' && backgroundedAt !== null) {
          const awayMs = Date.now() - backgroundedAt;
          backgroundedAt = null;
          if (awayMs >= TRANSIENT_BACKGROUND_MS) {
            appStateSub?.remove();
            Updates.reloadAsync().catch(() => {});
          }
          // else: transient return (picker/camera) — stay armed.
        }
      });
    };

    const runCheck = async (): Promise<boolean> => {
      try {
        const update = await Updates.checkForUpdateAsync();
        if (cancelled) return true;
        if (update.isAvailable) {
          await Updates.fetchUpdateAsync();
          if (cancelled) return true;
          otaAttemptedRef.current = true;
          hasPendingUpdate = true;
          scheduleBackgroundReload();
          return true;
        }
        // No update available — mark attempted so we do not loop.
        if (!cancelled) otaAttemptedRef.current = true;
        return true;
      } catch {
        return false;
      }
    };

    const delays = [0, 5000, 15000];
    const attempt = (idx: number) => {
      if (cancelled) return;
      if (idx >= delays.length) {
        // Retries exhausted — give up silently, app stays offline-capable.
        otaAttemptedRef.current = true;
        return;
      }
      const delay = delays[idx];
      if (delay === 0) {
        void runCheck().then((ok) => {
          if (cancelled) return;
          if (!ok) attempt(idx + 1);
        });
      } else {
        retryTimer = setTimeout(() => {
          if (cancelled) return;
          void runCheck().then((ok) => {
            if (cancelled) return;
            if (!ok) attempt(idx + 1);
          });
        }, delay);
      }
    };

    attempt(0);

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      appStateSub?.remove();
    };
  }, [appReady]);

  // 2. Non-critical startup work — RevenueCat init once, identity on user change.
  // Split on purpose: the old one-shot effect captured user?.id at appReady
  // time, so a guest->login after splash never re-ran identifyUser.
  useEffect(() => {
    if (!appReady || nonCriticalStartedRef.current) return;
    nonCriticalStartedRef.current = true;

    void (async () => {
      try {
        const { initRevenueCat } = await import('@/lib/revenuecat-service');
        initRevenueCat();
      } catch {
        // ignore
      }
    })();
  }, [appReady]);

  useEffect(() => {
    if (!appReady) return;
    void (async () => {
      try {
        const { identifyUser, logoutUser } = await import('@/lib/revenuecat-service');
        if (user?.id) {
          identifyUser(user.id).catch(() => {});
        } else {
          logoutUser().catch(() => {});
        }
      } catch {
        // ignore
      }
    })();
  }, [appReady, user?.id]);

  // 3. Push token + study reminders — deferred 4s after splash and staggered
  // 1.5s apart. The old code fired token registration + 2 permission requests
  // + 2 schedule calls the instant user?.id was set, which happened BEFORE the
  // splash hid — two system permission dialogs could appear over a splash
  // that cannot accept input, a textbook input-dispatch ANR.
  // Foreground-gated: permission dialogs must not appear while the app is
  // backgrounded. Single call site for token registration (auth-context copy removed).
  useEffect(() => {
    if (!appReady || !user?.id) return;

    let cancelled = false;
    let foregroundSub: { remove: () => void } | null = null;

    const runWhenForeground = (fn: () => void) => {
      if (cancelled) return;
      if (AppState.currentState === 'active' || AppState.currentState == null) {
        fn();
        return;
      }
      foregroundSub?.remove();
      foregroundSub = AppState.addEventListener('change', (next) => {
        if (cancelled) return;
        if (next === 'active') {
          foregroundSub?.remove();
          fn();
        }
      });
    };

    const t0 = setTimeout(() => {
      runWhenForeground(() => {
        if (cancelled) return;
        void (async () => {
          try {
            const { registerAndSavePushToken } = await import('@/lib/notification-service');
            await registerAndSavePushToken();
          } catch (error) {
            if (__DEV__) console.warn('[Notifications] Push token registration skipped:', error);
          }
        })();
      });
    }, 4000);

    const t1 = setTimeout(async () => {
      try {
        const { scheduleDailyStudyReminder } = await import('@/lib/study-reminder-service');
        await scheduleDailyStudyReminder();
      } catch (error) {
        if (__DEV__) console.warn('[Notifications] Study reminder scheduling skipped:', error);
      }
    }, 5500);

    const t2 = setTimeout(async () => {
      try {
        const { scheduleTestReminder } = await import('@/lib/study-reminder-service');
        await scheduleTestReminder();
      } catch (error) {
        if (__DEV__) console.warn('[Notifications] Test reminder skipped:', error);
      }
    }, 7000);

    return () => {
      cancelled = true;
      clearTimeout(t0);
      clearTimeout(t1);
      clearTimeout(t2);
      foregroundSub?.remove();
    };
  }, [appReady, user?.id]);

  // 4. Single one-shot splash gate — light design only (components/splash-screen).
  // Native splash hides on first mount, revealing the JS splash immediately;
  // the JS splash dismisses when BOTH auth has cleared AND the 2.2s minimum
  // display has elapsed (whichever is LONGER). The deadline is anchored to
  // splashStartRef and guarded by refs, so loading flip-flops, re-renders,
  // and the old AuthProvider Loader → AppContent SplashScreen remount swap
  // can never reset the timer or re-trigger the splash. showCustomSplash is
  // set to false exactly once and never returns to true.
  useEffect(() => {
    if (nativeHiddenRef.current) return;
    nativeHiddenRef.current = true;
    ExpoSplashScreen.hideAsync().catch(() => {});
  }, []);

  useEffect(() => {
    if (loading) return;
    if (splashDismissedRef.current) return;
    if (splashTimerRef.current) return;
    const MIN_SPLASH_MS = 2200;
    const elapsed = Date.now() - splashStartRef.current;
    const remaining = Math.max(0, MIN_SPLASH_MS - elapsed);
    splashTimerRef.current = setTimeout(() => {
      splashTimerRef.current = null;
      if (splashDismissedRef.current) return;
      // Recheck at fire time: a deep-link exchange may have flipped loading
      // back to true after this timer armed (INITIAL_SESSION false, then
      // handleDeepLink true). Dismissing then would hide the splash
      // mid-exchange — bail and let the next loading=false re-arm instead.
      if (loadingRef.current) return;
      splashDismissedRef.current = true;
      // Already hidden on mount; defensive second call is a no-op if hidden.
      ExpoSplashScreen.hideAsync().catch(() => {});
      setAppReady(true);
      setShowCustomSplash(false);
    }, remaining);
    // Intentionally no cleanup that clears the timer: clearing on every
    // loading flip was the reset path that could hold the splash forever
    // if flips landed before the 750ms deadline.
  }, [loading]);

  if (showCustomSplash) {
    return <SplashScreen />;
  }

  return (
    <>
      <NavigationThemeProvider value={navigationTheme}>
        <Stack>
          <Stack.Screen name="auth" options={{ headerShown: false }} />
          <Stack.Screen name="class-management/class-creation-screen" options={{ headerShown: false }} />
          <Stack.Screen name="class-management/role-selection-screen" options={{ headerShown: false }} />
          <Stack.Screen name="unit/create-unit" options={{ headerShown: false }} />
          <Stack.Screen name="unit/import-units" options={{ headerShown: false }} />
          <Stack.Screen name="explore-courses" options={{ headerShown: false }} />
          <Stack.Screen name="course-viewer" options={{ headerShown: false }} />
          <Stack.Screen name="all-notes" options={{ headerShown: false }} />
          <Stack.Screen name="my-notes" options={{ headerShown: false }} />
          <Stack.Screen name="course-visuals" options={{ headerShown: false }} />
          <Stack.Screen name="deep-research" options={{ headerShown: false }} />
          <Stack.Screen name="diagnostic" options={{ headerShown: false }} />
          <Stack.Screen name="google-drive" options={{ headerShown: false }} />

          <Stack.Screen name="exam-simulator" options={{ headerShown: false }} />
          <Stack.Screen name="planner" options={{ headerShown: false }} />
          <Stack.Screen name="study-together" options={{ headerShown: false }} />
          <Stack.Screen name="progress" options={{ headerShown: false }} />
          <Stack.Screen name="wrap/2026" options={{ headerShown: false }} />
          <Stack.Screen name="pricing" options={{ headerShown: false }} />
          <Stack.Screen name="flashcards" options={{ headerShown: false }} />
          <Stack.Screen name="app-settings" options={{ headerShown: false }} />
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        </Stack>
        <StatusBar style={isDark ? 'light' : 'dark'} />
      </NavigationThemeProvider>

    </>
  );
}

export default function RootLayout() {
  return (
    <AppThemeProvider>
      <AuthProvider>
        <ActiveCourseHost>
          <NetworkProvider>
            <ErrorBoundary>
              <CollaborativeStudyProvider>
                <AppContent />
              </CollaborativeStudyProvider>
            </ErrorBoundary>
          </NetworkProvider>
        </ActiveCourseHost>
      </AuthProvider>
      {/* Festive snow overlay (Dec 1–26) — touch-transparent, self-gated. */}
      <Snowfall />
    </AppThemeProvider>
  );
}

function ActiveCourseHost({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  return <ActiveCourseProvider userId={user?.id ?? null}>{children}</ActiveCourseProvider>;
}
