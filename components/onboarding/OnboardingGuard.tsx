import { useAuth } from '@/contexts/auth-context';
import { StudentAcademicInfo } from '@/lib/academic-config-service';
import { router } from 'expo-router';
import { ReactNode } from 'react';
import AcademicOnboarding from './academic-onboarding';

interface OnboardingGuardProps {
  children: ReactNode;
}

export function OnboardingGuard({ children }: OnboardingGuardProps) {
  const { requiresOnboarding, user, loading, checkOnboardingStatus, markOnboardingComplete } = useAuth();

  // If still loading auth state, show nothing (let AuthProvider handle loading state)
  if (loading) {
    return null;
  }

  // If no user, let the layout handle redirect to auth
  if (!user) {
    return null;
  }

  // If user still needs onboarding, show the onboarding flow
  if (requiresOnboarding) {
    const handleOnboardingComplete = async (_academicInfo?: StudentAcademicInfo) => {
      // Immediately flip the global requiresOnboarding flag to false.
      // This avoids the checkingOnboardingRef lock skipping re-checks
      // and prevents the screen from re-showing if the component remounts.
      markOnboardingComplete();
      // Re-sync server state in the background (non-blocking)
      checkOnboardingStatus();
      // Navigate directly to the unit dashboard
      router.replace('/(tabs)/unit-dashboard');
    };

    return (
      <AcademicOnboarding
        onComplete={handleOnboardingComplete}
        onCancel={() => {
          console.log('Onboarding cancelled');
        }}
      />
    );
  }

  // User is authenticated and has completed onboarding
  return <>{children}</>;
}

export default OnboardingGuard;

