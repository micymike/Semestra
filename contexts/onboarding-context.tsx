import { Course, storage } from '@/lib/storage';
import { createContext, ReactNode, useContext, useEffect, useState } from 'react';

interface OnboardingContextType {
  isLoading: boolean;
  showOnboarding: boolean;
  selectedCourse: Course | null;
  completeOnboarding: () => void;
  refreshCourse: () => void;
}

const OnboardingContext = createContext<OnboardingContextType | undefined>(undefined);

interface OnboardingProviderProps {
  children: ReactNode;
}

export function OnboardingProvider({ children }: OnboardingProviderProps) {
  const [isLoading, setIsLoading] = useState(true);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);

  useEffect(() => {
    checkOnboardingStatus();
  }, []);

  const checkOnboardingStatus = async () => {
    try {
      const [onboardingStatus, course] = await Promise.all([
        storage.getOnboardingStatus(),
        storage.getSelectedCourse(),
      ]);

      setSelectedCourse(course);

      // Show onboarding if not completed OR if no course is selected
      // This ensures users always have a course selected
      if (!onboardingStatus.completed || !course) {
        setShowOnboarding(true);
      }
    } catch (error) {
      console.error('Error checking onboarding status:', error);
      setShowOnboarding(true);
    } finally {
      setIsLoading(false);
    }
  };

  const completeOnboarding = () => {
    setShowOnboarding(false);
    refreshCourse();
  };

  const refreshCourse = async () => {
    try {
      const course = await storage.getSelectedCourse();
      setSelectedCourse(course);
    } catch (error) {
      console.error('Error refreshing course:', error);
    }
  };

  const value = {
    isLoading,
    showOnboarding,
    selectedCourse,
    completeOnboarding,
    refreshCourse,
  };

  return (
    <OnboardingContext.Provider value={value}>
      {children}
    </OnboardingContext.Provider>
  );
}

export function useOnboarding() {
  const context = useContext(OnboardingContext);
  if (context === undefined) {
    throw new Error('useOnboarding must be used within an OnboardingProvider');
  }
  return context;
}
