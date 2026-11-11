import '@/lib/global-error-handler';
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
import { AppState, InteractionManager } from 'react-native';
import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import * as Font from 'expo-font';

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

  // Icon fonts load after the first frame so glyph parsing does not compete
  // with auth restore for the JS thread. Icons pop in if they arrive late —
  // deliberate ANR tradeoff.
  useEffect(() => {
    const t = setTimeout(() => {
      Font.loadAsync({ ...Ionicons.font, ...MaterialIcons.font }).catch(() => {});
    }, 400);
    return () => clearTimeout(t);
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

    const scheduleBackgroundReload = () => {
      // Never reloadAsync() mid-session — only when the user backgrounds
      // the app, so in-progress work / navigation is not destroyed.
      appStateSub?.remove();
      appStateSub = AppState.addEventListener('change', (nextState) => {
        if (hasPendingUpdate && !cancelled && (nextState === 'background' || nextState === 'inactive')) {
          appStateSub?.remove();
          Updates.reloadAsync().catch(() => {});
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

  // 2. Non-critical startup work — all deferred until after the splash hides
  // and the first navigation settles. Staggered so fetch sockets, the bridge
  // and the JS promise queue never see a 6-way stampede in the same tick.
  // Guest path: none of these fire when !user.
  useEffect(() => {
    if (!appReady || nonCriticalStartedRef.current) return;
    nonCriticalStartedRef.current = true;

    const runNonCritical = async () => {
      // RevenueCat SDK init — deferred to idle. Currently stubs, but the
      // previous native SDK init on mount was 3rd in the stampede.
      try {
        const { initRevenueCat, identifyUser, logoutUser } = await import('@/lib/revenuecat-service');
        initRevenueCat();
        if (user?.id) {
          identifyUser(user.id).catch(() => {});
        } else {
          logoutUser().catch(() => {});
        }
      } catch {
        // ignore
      }
    };

    const t1 = setTimeout(() => {
      InteractionManager.runAfterInteractions(() => {
        void runNonCritical();
      });
    }, 600);

    return () => clearTimeout(t1);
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

  // 4. Coordinate App Readiness — splash hides on auth completion ONLY.
  // Auth is the sole gate now; OTA no longer holds the native splash.
  useEffect(() => {
    if (!loading) {
      ExpoSplashScreen.hideAsync().catch(() => {});
      setAppReady(true);

      const customSplashTimer = setTimeout(() => {
        setShowCustomSplash(false);
      }, 750);

      return () => clearTimeout(customSplashTimer);
    }
  }, [loading]);

  if (!appReady || showCustomSplash) {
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
          <Stack.Screen name="study-documents" options={{ headerShown: false }} />
          <Stack.Screen name="study-doc-chat" options={{ headerShown: false }} />
          <Stack.Screen name="exam-simulator" options={{ headerShown: false }} />
          <Stack.Screen name="planner" options={{ headerShown: false }} />
          <Stack.Screen name="progress" options={{ headerShown: false }} />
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
              <AppContent />
            </ErrorBoundary>
          </NetworkProvider>
        </ActiveCourseHost>
      </AuthProvider>
    </AppThemeProvider>
  );
}

function ActiveCourseHost({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  return <ActiveCourseProvider userId={user?.id ?? null}>{children}</ActiveCourseProvider>;
}
