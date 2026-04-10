// OnboardingGuard simplified - no complex onboarding flow in admin-semestra branch
import { useAuth } from '@/contexts/auth-context';
import { ReactNode } from 'react';

interface OnboardingGuardProps {
  children: ReactNode;
}

export function OnboardingGuard({ children }: OnboardingGuardProps) {
  const { user, loading } = useAuth();

  // If still loading auth state, show nothing
  if (loading) {
    return null;
  }

  // If no user, let the layout handle redirect to auth
  if (!user) {
    return null;
  }

  // User is authenticated - proceed directly to app
  return <>{children}</>;
}

export default OnboardingGuard;

