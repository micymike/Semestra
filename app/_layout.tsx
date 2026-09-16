import SplashScreen from '@/components/splash-screen';
import { AuthProvider, useAuth } from '@/contexts/auth-context';
import { NetworkProvider } from '@/contexts/network-context';
import { useNotificationHandler } from '@/hooks/use-notification-handler';
import { registerAndSavePushToken } from '@/lib/notification-service';
import { DarkTheme, ThemeProvider } from '@react-navigation/native';
import { Stack } from 'expo-router';
import * as ExpoSplashScreen from 'expo-splash-screen';
import * as Updates from 'expo-updates';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { useFonts } from 'expo-font';
import { Ionicons, MaterialIcons } from '@expo/vector-icons';

// Keep the native splash screen visible while we initialize the app
ExpoSplashScreen.preventAutoHideAsync();

function AppContent() {
  const { loading, user } = useAuth();
  const [appReady, setAppReady] = useState(false);
  const [showCustomSplash, setShowCustomSplash] = useState(true);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(!__DEV__); // Skip check in dev mode

  // Load icon fonts eagerly so tab bar icons render on web.
  // useFonts integrates with expo-font and ensures fonts are available
  // before the component tree paints — unlike the fire-and-forget
  // Ionicons.loadFont() which silently fails on web in production.
  const [fontsLoaded] = useFonts({
    ...Ionicons.font,
    ...MaterialIcons.font,
  });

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

  // 2. Register for push notifications on login
  useEffect(() => {
    if (user?.id) {
      registerAndSavePushToken().catch((error) => {
        console.warn('[Notifications] Push token registration skipped:', error);
      });
    }
  }, [user?.id]);

  // 3. Coordinate App Readiness
  useEffect(() => {
    // Only proceed if auth is done loading, update checking is finished, AND fonts are loaded
    if (!loading && !isCheckingUpdate && fontsLoaded) {
      ExpoSplashScreen.hideAsync().catch(() => {});
      setAppReady(true);
      
      // Show custom splash for 1.5 seconds, then fade out
      const customSplashTimer = setTimeout(() => {
        setShowCustomSplash(false);
      }, 1500);
      
      return () => clearTimeout(customSplashTimer);
    }
  }, [loading, isCheckingUpdate, fontsLoaded]);

  // Show custom splash screen while app is loading or checking updates
  if (isCheckingUpdate || !appReady || showCustomSplash) {
    return <SplashScreen />;
  }

  return (
    <>
      <ThemeProvider value={DarkTheme}>
        <Stack>
          <Stack.Screen name="auth" options={{ headerShown: false }} />
          <Stack.Screen name="class-management/class-creation-screen" options={{ headerShown: false }} />
          <Stack.Screen name="class-management/role-selection-screen" options={{ headerShown: false }} />
          <Stack.Screen name="unit/create-unit" options={{ headerShown: false }} />
          <Stack.Screen name="unit/import-units" options={{ headerShown: false }} />
          <Stack.Screen name="explore-courses" options={{ headerShown: false }} />
          <Stack.Screen name="course-viewer" options={{ headerShown: false }} />
          <Stack.Screen name="all-notes" options={{ headerShown: false }} />
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        </Stack>
        <StatusBar style="light" />
      </ThemeProvider>
    </>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <NetworkProvider>
        <AppContent />
      </NetworkProvider>
    </AuthProvider>
  );
}
