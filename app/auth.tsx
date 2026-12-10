import LoginScreen from '@/components/auth/login-screen';
import { useAuth } from '@/contexts/auth-context';
import { Redirect, useLocalSearchParams } from 'expo-router';
import { Platform } from 'react-native';

export default function AuthScreen() {
  const { user, loading } = useAuth();
  const params = useLocalSearchParams();
  const initialMode = typeof params.mode === 'string' ? params.mode : undefined;

  // Debug logging
  console.log('AuthScreen state:', { 
    user: user?.email, 
    loading, 
  });

  // If user is already authenticated, go straight to the app.
  if (user && !loading) {
    console.log('Redirecting to main app - user already authenticated');
    if (Platform.OS === 'web') {
      try {
        if (sessionStorage.getItem('semestra:study-invite')) return <Redirect href="/study-together" />;
      } catch { /* Restricted browser storage must not block sign-in. */ }
    }
    return <Redirect href="/(tabs)/ai-tools" />;
  }

  // Show login screen
  return (
    <LoginScreen
      initialMode={initialMode === 'signup' ? 'signup' : 'signin'}
      onAuthSuccess={() => {
        // Navigation will be handled by auth context state change
      }}
    />
  );
}
