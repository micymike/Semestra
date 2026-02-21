import { AcademicLevel } from '@/lib/archival';
import { Course } from '@/lib/storage';
import { createContext, ReactNode, useContext, useState } from 'react';

interface CourseContextType {
  currentCourse: Course | null;
  currentLevel: AcademicLevel | null;
  setCurrentCourse: (course: Course | null) => void;
  setCurrentLevel: (level: AcademicLevel | null) => void;
}

const CourseContext = createContext<CourseContextType | undefined>(undefined);

interface CourseProviderProps {
  children: ReactNode;
}

export function CourseProvider({ children }: CourseProviderProps) {
  const [currentCourse, setCurrentCourse] = useState<Course | null>(null);
  const [currentLevel, setCurrentLevel] = useState<AcademicLevel | null>(null);

  // Calculate current academic level based on course structure
  const getAcademicLevel = () => {
    if (!currentCourse) return null;
    
    const courseYear = parseInt(currentCourse.name.match(/\d{4}/)?.[0] || '2024');
    const courseSemester = currentCourse.name.toLowerCase().includes('semester 2') ? 2 : 1;
    
    return {
      year: courseYear,
      semester: courseSemester,
      status: courseYear === 2024 && courseSemester > 1 ? 'archived' : 'current'
    };
  };

  const academicLevel = getAcademicLevel();

  const value: CourseContextType = {
    currentCourse,
    currentLevel,
    setCurrentCourse,
    setCurrentLevel,
  };

  return (
    <CourseContext.Provider value={value}>
      {children}
    </CourseContext.Provider>
  );
}

export function useCourse() {
  const context = useContext(CourseContext);
  if (context === undefined) {
    throw new Error('useCourse must be used within a CourseProvider');
  }
  return context;
}

export { CourseContext };

