import { AVAILABLE_COURSES } from '@/constants/courses';
import { AcademicConfigService, StudentAcademicInfo } from '@/lib/academic-config-service';
import { Course } from '@/lib/course-service';
import { OnboardingService, OnboardingStep } from '@/lib/onboarding-service';
import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { useAuth } from './auth-context';

interface OnboardingContextType {
  isLoading: boolean;
  showOnboarding: boolean;
  selectedCourse: Course | null;
  academicInfo: StudentAcademicInfo | null;
  completeOnboarding: (studentInfo?: StudentAcademicInfo) => void;
  refreshCourse: () => void;
  switchCourse: (courseId: string) => Promise<void>;
  availableCourses: Course[];
}

const OnboardingContext = createContext<OnboardingContextType | undefined>(undefined);

interface OnboardingProviderProps {
  children: ReactNode;
}

export function OnboardingProvider({ children }: OnboardingProviderProps) {
  const { user, checkOnboardingStatus } = useAuth();
  const [isLoading, setIsLoading] = useState(true);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [selectedCourse, setSelectedCourse] = useState<Course | null>(null);
  const [academicInfo, setAcademicInfo] = useState<StudentAcademicInfo | null>(null);
  const [availableCourses, setAvailableCourses] = useState<Course[]>([]);

  const loadUserData = async () => {
    try {
      setIsLoading(true);
      
      // Load available courses from DB
      const dbCourses = await AcademicConfigService.getAllCourses();
      if (dbCourses.length > 0) {
        // Map DB courses to the expected UI interface
        const mappedCourses = dbCourses.map((c: any) => ({
          ...c,
          faculty: (c as any).faculty || 'Academic Faculty',
          department: (c as any).department || 'Department'
        }));
        setAvailableCourses(mappedCourses as any[]);
      } else {
        setAvailableCourses(AVAILABLE_COURSES);
      }
      
      // Only proceed if we have an authenticated user
      if (!user) {
        setShowOnboarding(true);
        setIsLoading(false);
        return;
      }
      
      // Check onboarding status first
      const onboardingStatus = await OnboardingService.checkOnboardingStatus(user.id);
      
      if (onboardingStatus.hasCompletedOnboarding) {
        // User has completed onboarding, load their data
        const info = onboardingStatus.academicInfo;
        if (info) {
          const mappedInfo: StudentAcademicInfo = {
            joiningYear: info.joiningYear,
            currentYear: info.currentYear,
            currentPeriodId: (info as any).currentPeriodId,
            currentPeriod: info.currentPeriod,
            selectedAcademicYear: info.selectedAcademicYear,
            selectedGroup: (info as any).groupName || 'General Class',
            course: {
              id: info.course.id,
              name: info.course.name,
              duration: info.course.duration
            }
          };
          setAcademicInfo(mappedInfo);
          setSelectedCourse({
            id: info.course.id,
            name: info.course.name,
            faculty: (info.course as any).faculty || 'Academic Faculty',
            department: (info.course as any).department || 'Department',
            duration: info.course.duration,
          });
        }
        setShowOnboarding(false);
      } else {
        // User needs onboarding
        setShowOnboarding(true);
      }
    } catch (error) {
      console.error('Error loading user data:', error);
      setShowOnboarding(true);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadUserData();
  }, [user]);

  const completeOnboarding = async (studentInfo?: StudentAcademicInfo) => {
    if (studentInfo && user) {
      try {
        // Mark profile setup as completed if user profile exists
        if (studentInfo) {
          await OnboardingService.completeOnboardingStep(user.id, OnboardingStep.PROFILE_SETUP);
        }
        
        setAcademicInfo(studentInfo);
        setSelectedCourse({
          id: studentInfo.course.id,
          name: studentInfo.course.name,
          faculty: 'Unknown Faculty', // Default since not in StudentAcademicInfo
          department: 'Unknown Department', // Default since not in StudentAcademicInfo
          duration: studentInfo.course.duration,
        });
        
        setShowOnboarding(false);
        
        // Re-check onboarding status to update auth context
        await checkOnboardingStatus();
      } catch (error) {
        console.error('Error completing onboarding:', error);
      }
    }
    
    // Refresh data regardless
    await loadUserData();
  };

  const refreshCourse = async () => {
    await loadUserData();
  };

  const switchCourse = async (courseId: string) => {
    try {
      if (!user) return;
      
      // Find course from available courses (which now come from DB)
      let newCourse = availableCourses.find(course => course.id === courseId);
      
      // If not found in current state, try to fetch from DB directly
      if (!newCourse) {
        const dbCourse = await AcademicConfigService.getCourseById(courseId);
        if (dbCourse) {
          newCourse = {
            ...dbCourse,
            faculty: (dbCourse as any).faculty || 'Academic Faculty',
            department: (dbCourse as any).department || 'Department'
          } as Course;
        }
      }
      
      if (newCourse && academicInfo) {
        // Update academic info with new course
        const updatedInfo: StudentAcademicInfo = {
          ...academicInfo,
          course: {
            id: newCourse.id,
            name: newCourse.name,
            duration: newCourse.duration || 4,
          }
        };
        
        await AcademicConfigService.saveStudentAcademicInfo(user.id, updatedInfo);
        setSelectedCourse({
          id: newCourse.id,
          name: newCourse.name,
          faculty: newCourse.faculty,
          department: newCourse.department,
          duration: newCourse.duration,
        });
        setAcademicInfo(updatedInfo);
        
        // Re-check onboarding status
        await checkOnboardingStatus();
      }
    } catch (error) {
      console.error('Error switching course:', error);
    }
  };

  const value = {
    isLoading,
    showOnboarding,
    selectedCourse,
    academicInfo,
    completeOnboarding,
    refreshCourse,
    switchCourse,
    availableCourses,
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
