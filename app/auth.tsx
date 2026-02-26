import LoginScreen from '@/components/auth/login-screen';
import { useAuth } from '@/contexts/auth-context';
import { Redirect, useLocalSearchParams } from 'expo-router';

export default function AuthScreen() {
  const { user, loading } = useAuth();
  const params = useLocalSearchParams();
  const initialMode = typeof params.mode === 'string' ? params.mode : undefined;

  // If user is already authenticated, redirect to home
  if (user && !loading) {
    return <Redirect href="/(tabs)" />;
  }

  // Show login screen
  return (
    <LoginScreen
      initialMode={initialMode === 'signup' ? 'signup' : 'signin'}
      onAuthSuccess={() => {
        // Navigation will be handled by the auth context state change
      }}
    />
  );
}
