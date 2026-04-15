import ClassCreationScreen from '@/app/auth/class-creation-screen';
import InviteCodeScreen from '@/app/auth/invite-code-screen';
import RoleSelectionScreen from '@/app/auth/role-selection-screen';
import LoginScreen from '@/components/auth/login-screen';
import { useAuth } from '@/contexts/auth-context';
import { Redirect, useLocalSearchParams } from 'expo-router';

export default function AuthScreen() {
  const { user, loading, role, isEnrolled } = useAuth();
  const params = useLocalSearchParams();
  const initialMode = typeof params.mode === 'string' ? params.mode : undefined;

  // Debug logging
  console.log('AuthScreen state:', { 
    user: user?.email, 
    loading, 
    role, 
    isEnrolled 
  });

  // If user is already authenticated and enrolled, or is an admin, redirect to main app
  if (user && !loading && (isEnrolled || role === 'admin')) {
    console.log('Redirecting to main app - user is enrolled or admin');
    return <Redirect href="/(tabs)" />;
  }

  // If user is authenticated but not enrolled
  if (user && !loading && !isEnrolled && role !== 'admin') {
    console.log('Showing role selection - user needs to choose their path');
    // Class reps should see class creation, others see role selection
    if (role === 'class_rep') {
      return <ClassCreationScreen />;
    }
    return <RoleSelectionScreen />;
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
