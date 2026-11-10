import LoginScreen from '@/components/auth/login-screen';
import { useAuth } from '@/contexts/auth-context';
import { Redirect, useLocalSearchParams } from 'expo-router';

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
