import { Redirect } from 'expo-router';
import { useAuth } from '@/contexts/auth-context';

export default function AuthCallbackScreen() {
  const { user } = useAuth();
  
  // If user is authenticated, redirect to main app
  if (user) {
    return <Redirect href="/(tabs)" />;
  }
  
  // If not authenticated, redirect to auth screen
  return <Redirect href="/auth" />;
}
