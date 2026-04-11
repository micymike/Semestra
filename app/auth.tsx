import ClassCreationScreen from '@/app/auth/class-creation-screen';
import InviteCodeScreen from '@/app/auth/invite-code-screen';
import LoginScreen from '@/components/auth/login-screen';
import { useAuth } from '@/contexts/auth-context';
import { Redirect, useLocalSearchParams } from 'expo-router';

export default function AuthScreen() {
  const { user, loading, requiresOnboarding, role, isEnrolled } = useAuth();
  const params = useLocalSearchParams();
  const initialMode = typeof params.mode === 'string' ? params.mode : undefined;

  // If user is already authenticated and enrolled, or is an admin, redirect to main app
  if (user && !loading && (isEnrolled || role === 'admin')) {
    return <Redirect href="/(tabs)" />;
  }

  // If user is authenticated but not enrolled
  if (user && !loading && !isEnrolled && role !== 'admin') {
    // Class reps should see class creation, others see invite code
    if (role === 'class_rep') {
      return <ClassCreationScreen />;
    }
    return <InviteCodeScreen />;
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
