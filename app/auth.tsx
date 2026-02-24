import LoginScreen from '@/components/auth/login-screen';
import { useAuth } from '@/contexts/auth-context';
import { Redirect } from 'expo-router';
import { useEffect } from 'react';

export default function AuthScreen() {
  const { user, loading } = useAuth();

  // If user is already authenticated, redirect to home
  if (user && !loading) {
    return <Redirect href="/(tabs)" />;
  }

  // Show login screen
  return (
    <LoginScreen
      onAuthSuccess={() => {
        // Navigation will be handled by the auth context state change
      }}
    />
  );
}
