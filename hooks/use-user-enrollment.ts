import { AcademicConfigService } from '@/lib/academic-config-service-v2';
import { InviteCodeService } from '@/lib/invite-code-service';
import { supabase } from '@/lib/supabase-client';
import { useCallback, useEffect, useState } from 'react';

interface CourseInfo {
  id: string;
  name: string;
  faculty: string;
  department: string;
  code?: string;
  displayName?: string;
}

interface EnrollmentInfo {
  courseInfo: CourseInfo | null;
  allCourses: CourseInfo[];
  unitId: string | null;
  classId: string | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

/**
 * Shared hook for loading user enrollment/course information.
 * Replaces the duplicated enrollment logic across index.tsx, settings.tsx,
 * bulletin-tab.tsx, and unit-dashboard.tsx.
 */
export function useUserEnrollment(userId: string | undefined): EnrollmentInfo {
  const [courseInfo, setCourseInfo] = useState<CourseInfo | null>(null);
  const [allCourses, setAllCourses] = useState<CourseInfo[]>([]);
  const [unitId, setUnitId] = useState<string | null>(null);
  const [classId, setClassId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadEnrollment = useCallback(async () => {
    if (!userId) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      setError(null);

      // Check user role
      const { data: userData } = await supabase
        .from('users')
        .select('role')
        .eq('id', userId)
        .maybeSingle();

      const isClassRep = userData?.role === 'class_rep';

      if (isClassRep) {
        // Class rep: get from class_enrollments + classes
        const { data: enrollmentData } = await supabase
          .from('class_enrollments')
          .select('class_id')
          .eq('user_id', userId)
          .eq('is_active', true);

        if (enrollmentData && enrollmentData.length > 0) {
          const classIds = enrollmentData.map(e => e.class_id);
          const resolvedClassId = classIds[0];

          const { data: classesData } = await supabase
            .from('classes')
            .select('id, course_name, name, code, faculty')
            .in('id', classIds);

          if (classesData && classesData.length > 0) {
            const courses: CourseInfo[] = classesData.map(c => ({
              id: c.id,
              name: c.course_name,
              faculty: c.faculty || c.course_name || 'General Studies',
              department: c.course_name || c.faculty || 'General Studies',
              code: c.code,
              displayName: c.name,
            }));

            setAllCourses(courses);
            setCourseInfo(courses[0]);
            setClassId(resolvedClassId);

            // Get first unit for this class
            const { data: units } = await supabase
              .from('units')
              .select('id')
              .eq('class_id', resolvedClassId)
              .limit(1);

            if (units && units.length > 0) {
              setUnitId(units[0].id);
            }
          }
        }
      } else {
        // Student: get from class_enrollments + classes
        const { data: enrollmentData } = await supabase
          .from('class_enrollments')
          .select('class_id')
          .eq('user_id', userId)
          .eq('is_active', true)
          .limit(1);

        if (enrollmentData && enrollmentData.length > 0) {
          const resolvedClassId = enrollmentData[0].class_id;
          setClassId(resolvedClassId);

          const { data: classData } = await supabase
            .from('classes')
            .select('id, course_name, name, code, faculty')
            .eq('id', resolvedClassId)
            .maybeSingle();

          if (classData) {
            let courseDetails = null;
            try {
              courseDetails = await AcademicConfigService.getCourseById(classData.id);
            } catch {
              // Use class data as fallback
            }

            const info: CourseInfo = {
              id: classData.id,
              name: classData.course_name,
              faculty: courseDetails?.name || classData.faculty || classData.course_name || 'General Studies',
              department: courseDetails?.name || classData.course_name || 'General Studies',
              code: classData.code,
              displayName: classData.name,
            };

            setCourseInfo(info);
            setAllCourses([info]);

            // Get first unit
            const { data: units } = await supabase
              .from('units')
              .select('id')
              .eq('class_id', resolvedClassId)
              .limit(1);

            if (units && units.length > 0) {
              setUnitId(units[0].id);
            }
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load enrollment');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    loadEnrollment();
  }, [loadEnrollment]);

  return {
    courseInfo,
    allCourses,
    unitId,
    classId,
    loading,
    error,
    refresh: loadEnrollment,
  };
}
