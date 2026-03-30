import SplashScreen from '@/components/splash-screen';
import { AuthProvider, useAuth } from '@/contexts/auth-context';
import { OnboardingProvider } from '@/contexts/onboarding-context';
import { useNotificationHandler } from '@/hooks/use-notification-handler';
import { DarkTheme, ThemeProvider } from '@react-navigation/native';
import { Stack } from 'expo-router';
import * as ExpoSplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';

// Keep the native splash screen visible while we initialize the app
ExpoSplashScreen.preventAutoHideAsync();

function AppContent() {
  const { loading } = useAuth();
  const [appReady, setAppReady] = useState(false);
  const [showCustomSplash, setShowCustomSplash] = useState(true);
  useNotificationHandler();

  useEffect(() => {
    // Safety timeout to prevent splash screen from hanging
    const safetyTimeout = setTimeout(() => {
      console.warn('[Splash] Auth loading taking too long, forcing app start');
      ExpoSplashScreen.hideAsync();
      setAppReady(true);
      setShowCustomSplash(false);
    }, 10000); // 10 second safety timeout

    // Mark app as ready when auth is loaded
    if (!loading) {
      clearTimeout(safetyTimeout);
      // Keep native splash for a bit longer, then show custom splash
      setTimeout(() => {
        ExpoSplashScreen.hideAsync();
        setTimeout(() => {
          setAppReady(true);
          setTimeout(() => setShowCustomSplash(false), 2000); // Show custom splash for 2 seconds
        }, 100);
      }, 500);
    }

    return () => clearTimeout(safetyTimeout);
  }, [loading]);

  // Show custom splash screen while app is loading or during the initial delay
  if (!appReady || showCustomSplash) {
    return <SplashScreen />;
  }

  return (
    <>
      <ThemeProvider value={DarkTheme}>
        <Stack>
          <Stack.Screen name="auth" options={{ headerShown: false }} />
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
      <OnboardingProvider>
        <AppContent />
      </OnboardingProvider>
    </AuthProvider>
  );
}
