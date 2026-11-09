import SplashScreen from '@/components/splash-screen';
import { AuthProvider, useAuth } from '@/contexts/auth-context';
import { NetworkProvider } from '@/contexts/network-context';
import { useNotificationHandler } from '@/hooks/use-notification-handler';
import { registerAndSavePushToken } from '@/lib/notification-service';
import { scheduleDailyStudyReminder, scheduleTestReminder } from '@/lib/study-reminder-service';
import { useAppSession } from '@/lib/use-app-session';
import { initRevenueCat, identifyUser, logoutUser } from '@/lib/revenuecat-service';

import { ThemeProvider as NavigationThemeProvider } from '@react-navigation/native';
import { ThemeProvider as AppThemeProvider, useTheme } from '@/contexts/theme-context';
import { ActiveCourseProvider } from '@/contexts/active-course-context';
import { Stack } from 'expo-router';
import * as ExpoSplashScreen from 'expo-splash-screen';
import * as Updates from 'expo-updates';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import * as Font from 'expo-font';

// Silence verbose console logs in production — keep warn/error for diagnostics.
if (!__DEV__) {
  const noop = () => {};
  console.log = noop;
  console.debug = noop;
  console.info = noop;
}

// Keep the native splash screen visible while we initialize the app
ExpoSplashScreen.preventAutoHideAsync();

function AppContent() {
  const { loading, user } = useAuth();
  const { navigationTheme, isDark } = useTheme();
  const [appReady, setAppReady] = useState(false);
  const [showCustomSplash, setShowCustomSplash] = useState(true);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(!__DEV__); // Skip check in dev mode

  // Load icon fonts in background — fire-and-forget so the app is never
  // blocked.  On web the fonts may arrive a tick late; the tab bar icons
  // simply pop in once the CSS @font-face kicks in.
  useEffect(() => {
    Font.loadAsync({ ...Ionicons.font, ...MaterialIcons.font }).catch(() => {});
  }, []);

  useNotificationHandler(user);

  // 1. Handle OTA Updates First (Only in Production)
  useEffect(() => {
    if (__DEV__) return; // Do not run update logic in expo go / local development

    async function handleUpdates() {
      try {
        const update = await Updates.checkForUpdateAsync();
        if (update.isAvailable) {
          await Updates.fetchUpdateAsync();
          await Updates.reloadAsync();
          return; // Stop execution here, app is restarting
        }
      } catch (error) {
        // Silently ignore network/fetch failures so app still opens offline
      } finally {
        setIsCheckingUpdate(false);
      }
    }

    handleUpdates();
  }, []);

  // 2B. Initialize RevenueCat + identify user
  useEffect(() => {
    initRevenueCat();
  }, []);

  useEffect(() => {
    if (user?.id) {
      identifyUser(user.id).catch(() => {});
    } else {
      logoutUser().catch(() => {});
    }
  }, [user?.id]);

  // 3. Register for push notifications on login + schedule daily study reminder
  useEffect(() => {
    if (user?.id) {
      registerAndSavePushToken().catch((error) => {
        console.warn('[Notifications] Push token registration skipped:', error);
      });
      scheduleDailyStudyReminder().catch((error) => {
        console.warn('[Notifications] Study reminder scheduling skipped:', error);
      });
      scheduleTestReminder().catch((error) => {
        console.warn('[Notifications] Test reminder skipped:', error);
      });
    }
  }, [user?.id]);

  // 4. Track app usage sessions (foreground/background/time-in-app)
  useAppSession(user?.id);

  // 3. Coordinate App Readiness
  useEffect(() => {
    // Only proceed if auth is done loading AND update checking is finished
    if (!loading && !isCheckingUpdate) {
      ExpoSplashScreen.hideAsync().catch(() => {});
      setAppReady(true);
      
      // Show custom splash for 1.5 seconds, then fade out
      const customSplashTimer = setTimeout(() => {
        setShowCustomSplash(false);
      }, 1500);
      
      return () => clearTimeout(customSplashTimer);
    }
  }, [loading, isCheckingUpdate]);

  // Show custom splash screen while app is loading or checking updates
  if (isCheckingUpdate || !appReady || showCustomSplash) {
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
            <AppContent />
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
