import { AVAILABLE_COURSES } from '@/constants/courses';
import { AcademicConfigService, StudentAcademicInfo } from '@/lib/academic-config-service';
import { Course } from '@/lib/course-service';
import { OnboardingService, OnboardingStep } from '@/lib/onboarding-service';
import { storage } from '@/lib/storage';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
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
  userRole: 'student' | 'lecturer' | 'class_rep' | 'admin';
  viewingPeriodId: string | null;
  setViewingPeriodId: (id: string | null) => void;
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
  const [userRole, setUserRole] = useState<'student' | 'lecturer' | 'class_rep' | 'admin'>('student');
  const [viewingPeriodId, setViewingPeriodId] = useState<string | null>(null);

  const loadUserData = useCallback(async () => {
    try {
      setIsLoading(true);
      
      // OPTIMISTIC/OFFLINE: Try loading from storage first for immediate UI
      const [cachedCourses, cachedInfo] = await Promise.all([
        storage.getData<Course[]>('AVAILABLE_COURSES'),
        storage.getData<StudentAcademicInfo>('ACADEMIC_INFO')
      ]);

      if (cachedCourses) {
        setAvailableCourses(cachedCourses);
      }
      if (cachedInfo) {
        setAcademicInfo(cachedInfo);
        setSelectedCourse({
          id: cachedInfo.course.id,
          name: cachedInfo.course.name,
          faculty: (cachedInfo.course as any).faculty || 'Academic Faculty',
          department: (cachedInfo.course as any).department || 'Department',
          duration: cachedInfo.course.duration,
        });
      }

      // SYNC: Load available courses from DB
      const dbCourses = await AcademicConfigService.getAllCourses();
      if (dbCourses.length > 0) {
        const mappedCourses = dbCourses.map((c: any) => ({
          ...c,
          faculty: (c as any).faculty || 'Academic Faculty',
          department: (c as any).department || 'Department'
        }));
        setAvailableCourses(mappedCourses as any[]);
        await storage.saveData('AVAILABLE_COURSES', mappedCourses);
      } else if (!cachedCourses) {
        setAvailableCourses(AVAILABLE_COURSES);
      }
      
      if (!user) {
        setShowOnboarding(true);
        setIsLoading(false);
        return;
      }
      
      const onboardingStatus = await OnboardingService.checkOnboardingStatus(user.id);
      
      if (onboardingStatus.hasCompletedOnboarding) {
        const info = onboardingStatus.academicInfo || cachedInfo;
        if (info) {
          const mappedInfo: StudentAcademicInfo = {
            joiningYear: info.joiningYear,
            currentYear: info.currentYear,
            currentPeriodId: info.currentPeriodId,
            currentPeriod: info.currentPeriod,
            selectedAcademicYear: info.selectedAcademicYear,
            selectedGroup: 'selectedGroup' in info ? (info as any).selectedGroup : (info.groupName || 'General Class'),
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
            faculty: (info.course as any).faculty || (cachedInfo?.course as any)?.faculty || 'Academic Faculty',
            department: (info.course as any).department || (cachedInfo?.course as any)?.department || 'Department',
            duration: info.course.duration,
          });
          
          if (onboardingStatus.userProfile?.role) {
            setUserRole(onboardingStatus.userProfile.role as any);
          }
          
          await storage.saveData('ACADEMIC_INFO', mappedInfo);
        }
        setShowOnboarding(false);
      } else {
        setShowOnboarding(true);
      }
    } catch (error) {
      console.error('Error loading user data:', error);
      // If we have data from state, we can still show the app
      if (academicInfo) {
        setShowOnboarding(false);
      } else {
        setShowOnboarding(true);
      }
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadUserData();
  }, [user]);

  const completeOnboarding = useCallback(async (studentInfo?: StudentAcademicInfo) => {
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
  }, [user, loadUserData, checkOnboardingStatus]);

  const refreshCourse = useCallback(async () => {
    await loadUserData();
  }, [loadUserData]);

  const switchCourse = useCallback(async (courseId: string) => {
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
  }, [user, availableCourses, academicInfo, checkOnboardingStatus]);

  const value = useMemo(() => ({
    isLoading,
    showOnboarding,
    selectedCourse,
    academicInfo,
    completeOnboarding,
    refreshCourse,
    switchCourse,
    availableCourses,
    userRole,
    viewingPeriodId,
    setViewingPeriodId,
  }), [
    isLoading,
    showOnboarding,
    selectedCourse,
    academicInfo,
    completeOnboarding,
    refreshCourse,
    switchCourse,
    availableCourses,
    userRole,
    viewingPeriodId,
  ]);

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
