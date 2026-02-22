import { CourseSelectionScreen } from '@/components/onboarding/course-selection-screen';
import { OnboardingProvider, useOnboarding } from '@/contexts/onboarding-context';
import { DarkTheme, ThemeProvider } from '@react-navigation/native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';

function AppContent() {
  const { isLoading, showOnboarding, completeOnboarding } = useOnboarding();

  if (isLoading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#1a1a1a' }}>
        <ActivityIndicator size="large" color="#10b981" />
      </View>
    );
  }

  return (
    <>
      <ThemeProvider value={DarkTheme}>
        <Stack>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="modal" options={{ presentation: 'modal', title: 'Modal' }} />
        </Stack>
        <StatusBar style="light" />
      </ThemeProvider>
      
      <CourseSelectionScreen
        visible={showOnboarding}
        onComplete={completeOnboarding}
        isInitialSetup={true}
      />
    </>
  );
}

export default function RootLayout() {
  return (
    <OnboardingProvider>
      <AppContent />
    </OnboardingProvider>
  );
}
