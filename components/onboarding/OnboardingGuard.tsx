import { useAuth } from '@/contexts/auth-context';
import { ReactNode } from 'react';
import AcademicOnboarding from './academic-onboarding';

interface OnboardingGuardProps {
  children: ReactNode;
}

export function OnboardingGuard({ children }: OnboardingGuardProps) {
  const { requiresOnboarding, onboardingStep, user, loading, checkOnboardingStatus } = useAuth();

  // If still loading auth state, show nothing (let AuthProvider handle loading state)
  if (loading) {
    return null;
  }

  // If no user, let the layout handle redirect to auth
  if (!user) {
    return null;
  }

  // If user needs onboarding, show appropriate onboarding flow
  if (requiresOnboarding) {
    // For academic onboarding, we'll use the existing AcademicOnboarding component
    // since it handles course, year, semester, and group selection
    const handleOnboardingComplete = async () => {
      // Re-check onboarding status to see if user completed the flow
      await checkOnboardingStatus();
    };

    return (
      <AcademicOnboarding 
        onComplete={handleOnboardingComplete}
        onCancel={() => {
          // Optional: Allow users to skip onboarding for now
          // You might want to track this as a skipped step
          console.log('Onboarding cancelled');
        }}
      />
    );
  }

  // User is authenticated and has completed onboarding
  return <>{children}</>;
}

export default OnboardingGuard;
