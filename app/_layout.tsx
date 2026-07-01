import SplashScreen from '@/components/splash-screen';
import { AuthProvider, useAuth } from '@/contexts/auth-context';
import { NetworkProvider } from '@/contexts/network-context';
import { useNotificationHandler } from '@/hooks/use-notification-handler';
import { DarkTheme, ThemeProvider } from '@react-navigation/native';
import { Stack } from 'expo-router';
import * as ExpoSplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';

// Keep the native splash screen visible while we initialize the app
ExpoSplashScreen.preventAutoHideAsync();

function AppContent() {
  const { loading, user } = useAuth();
  const [appReady, setAppReady] = useState(false);
  const [showCustomSplash, setShowCustomSplash] = useState(true);
  useNotificationHandler(user);

  // Register for push notifications on login
  useEffect(() => {
    if (user?.id) {
      import('@/lib/expo-push-service').then(({ registerAndSaveExpoPushToken }) => {
        registerAndSaveExpoPushToken();
      });
    }
  }, [user?.id]);

  useEffect(() => {
    // Mark app as ready when auth is loaded
    if (!loading) {
      ExpoSplashScreen.hideAsync();
      setAppReady(true);
      // Show custom splash for 1.5 seconds, then fade out
      const customSplashTimer = setTimeout(() => {
        setShowCustomSplash(false);
      }, 1500);
      return () => clearTimeout(customSplashTimer);
    }
  }, [loading]);

  // Show custom splash screen while app is loading
  if (!appReady || showCustomSplash) {
    return <SplashScreen />;
  }

  return (
    <>
      <ThemeProvider value={DarkTheme}>
        <Stack>
          <Stack.Screen name="auth" options={{ headerShown: false }} />
          <Stack.Screen name="class-management" options={{ headerShown: false }} />
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="modal" options={{ presentation: 'modal', title: 'Modal' }} />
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
