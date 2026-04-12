// Academic Configuration Service v2.0
// Simplified structure with period management by Class Reps

import { supabase } from './supabase-client'

export interface Course {
  id: string
  code: string
  name: string
  description?: string
  duration: number
}

export interface AcademicPeriod {
  id: string
  courseId: string
  joiningYear: number
  name: string
  slug: string
  sequence: number
  startDate?: string
  endDate?: string
  isActive: boolean
  isArchived: boolean
  createdBy: string
  createdAt: string
}

export interface StudentAcademicInfo {
  joiningYear: number
  currentYear: number
  currentPeriodId?: string
  currentPeriod?: string
  selectedGroup: string
  course: {
    id: string
    name: string
    duration: number
  }
}

export interface Enrollment {
  id: string
  userId: string
  courseId: string
  joiningYear: number
  role: 'student' | 'lecturer' | 'class_rep'
  enrolledAt: string
}

export interface Unit {
  id: string
  courseId: string
  periodId: string
  code: string
  name: string
  description?: string
  lecturerId?: string
  createdAt: string
}

export interface Channel {
  id: string
  name: string
  type: 'general' | 'unit' | 'announcement'
  description?: string
  courseId?: string
  unitId?: string
  periodId?: string
  createdBy: string
  isActive: boolean
  createdAt: string
}

export class AcademicConfigService {
  
  // ── Course Management ────────────────────────────────────────────────────────
  
  static async getAllCourses(): Promise<Course[]> {
    try {
      // Get all courses from courses table
      const { data: coursesData, error: coursesError } = await supabase
        .from('courses')
        .select('id, code, name, description, duration')
        .order('code');

      if (coursesError) throw coursesError;

      // Get all classes and convert to Course format
      const { data: classesData, error: classesError } = await supabase
        .from('classes')
        .select('id, course_name, created_by')
        .order('course_name');

      if (classesError) throw classesError;

      // Convert classes to Course format
      const classesAsCourses = (classesData || []).map(cls => ({
        id: cls.id,
        code: cls.course_name.split(' ')[0] || cls.course_name,
        name: cls.course_name,
        description: `Class created by ${cls.created_by}`,
        duration: 4 // Default duration
      }));

      // Combine both arrays
      const allCourses = [...(coursesData || []), ...classesAsCourses];
      
      // Sort by name for consistent ordering
      return allCourses.sort((a, b) => a.name.localeCompare(b.name));
    } catch (error) {
      console.error('Get all courses error:', error);
      return [];
    }
  }

  static async getCourseById(courseId: string): Promise<Course | null> {
    try {
      // First try to find in courses table
      const { data: courseData, error: courseError } = await supabase
        .from('courses')
        .select('id, code, name, description, duration')
        .eq('id', courseId)
        .maybeSingle();

      if (courseError) throw courseError;
      if (courseData) return courseData;

      // If not found in courses, try classes table (for backward compatibility)
      const { data: classData, error: classError } = await supabase
        .from('classes')
        .select('id, course_name, created_by')
        .eq('id', courseId)
        .maybeSingle();

      if (classError) throw classError;
      if (classData) {
        // Convert class data to Course format
        return {
          id: classData.id,
          code: classData.course_name.split(' ')[0] || classData.course_name,
          name: classData.course_name,
          description: `Class created by ${classData.created_by}`,
          duration: 4 // Default duration
        };
      }

      throw new Error('Course not found in either courses or classes table');
    } catch (error) {
      console.error('Get course by ID error:', error);
      return null;
    }
  }

  static async getCourseByCode(courseCode: string): Promise<Course | null> {
    try {
      const { data, error } = await supabase
        .from('courses')
        .select('id, code, name, description, duration')
        .eq('code', courseCode)
        .single();

      if (error) throw error;
      return data;
    } catch (error) {
      console.error('Get course by code error:', error);
      return null;
    }
  }

  // ── Academic Period Management ────────────────────────────────────────────
  
  static async getAcademicPeriods(courseId: string, joiningYear: number): Promise<AcademicPeriod[]> {
    try {
      const { data, error } = await supabase
        .from('academic_periods')
        .select('*')
        .eq('course_id', courseId)
        .eq('joining_year', joiningYear)
        .eq('is_active', true)
        .order('sequence');

      if (error) throw error;
      return data || [];
    } catch (error) {
      console.error('Get academic periods error:', error);
      return [];
    }
  }

  static async createAcademicPeriod(
    courseId: string,
    joiningYear: number,
    name: string,
    slug: string,
    sequence: number,
    createdBy: string,
    startDate?: string,
    endDate?: string
  ): Promise<AcademicPeriod | null> {
    try {
      const { data, error } = await supabase
        .from('academic_periods')
        .insert({
          course_id: courseId,
          joining_year: joiningYear,
          name,
          slug,
          sequence,
          start_date: startDate,
          end_date: endDate,
          is_active: true,
          is_archived: false,
          created_by: createdBy
        })
        .select('*')
        .single();

      if (error) throw error;
      return data;
    } catch (error) {
      console.error('Create academic period error:', error);
      return null;
    }
  }

  static async archiveAcademicPeriod(periodId: string): Promise<boolean> {
    try {
      const { error } = await supabase
        .from('academic_periods')
        .update({ 
          is_active: false, 
          is_archived: true,
          updated_at: new Date().toISOString()
        })
        .eq('id', periodId);

      if (error) throw error;
      return true;
    } catch (error) {
      console.error('Archive academic period error:', error);
      return false;
    }
  }

  // ── Student Academic Info Management ────────────────────────────────────────
  
  static async saveStudentAcademicInfo(userId: string, academicInfo: StudentAcademicInfo): Promise<boolean> {
    try {
      console.log('💾 Saving academic info:', academicInfo);

      const { data, error } = await supabase
        .from('student_academic_info')
        .upsert({
          user_id: userId,
          course_id: academicInfo.course.id,
          course_code: academicInfo.course.name.split(' ')[0] || academicInfo.course.name, // Extract code for simplicity
          course_name: academicInfo.course.name,
          joining_year: academicInfo.joiningYear,
          current_year: academicInfo.currentYear,
          current_period_id: academicInfo.currentPeriodId,
          group_name: academicInfo.selectedGroup,
          updated_at: new Date().toISOString()
        }, {
          onConflict: 'user_id'
        });

      if (error) throw error;
      console.log('✅ Academic info saved successfully');
      return true;
    } catch (error) {
      console.error('❌ Save student academic info error:', error);
      return false;
    }
  }

  static async getStudentAcademicInfo(userId: string): Promise<StudentAcademicInfo | null> {
    try {
      const { data, error } = await supabase
        .from('student_academic_info')
        .select(`
          id,
          user_id,
          course_id,
          course_code,
          course_name,
          joining_year,
          current_year,
          current_period_id,
          group_name,
          created_at
        `)
        .eq('user_id', userId)
        .maybeSingle();

      if (error) throw error;
      if (!data) return null;

      // Get period details if current_period_id exists
      let currentPeriod = null;
      if (data.current_period_id) {
        const { data: periodData } = await supabase
          .from('academic_periods')
          .select('name, slug')
          .eq('id', data.current_period_id)
          .single();
        
        currentPeriod = periodData?.name || data.current_period_id;
      }

      return {
        joiningYear: data.joining_year,
        currentYear: data.current_year,
        currentPeriodId: data.current_period_id,
        currentPeriod: currentPeriod || 'Not Set',
        selectedGroup: data.group_name || 'General Class',
        course: {
          id: data.course_id,
          name: data.course_name,
          duration: 4, // Default duration
        },
      };
    } catch (error) {
      console.error('Get student academic info error:', error);
      return null;
    }
  }

  // ── Enrollment Management ────────────────────────────────────────────────
  
  static async enrollUser(
    userId: string,
    courseId: string,
    joiningYear: number,
    role: 'student' | 'lecturer' | 'class_rep' = 'student'
  ): Promise<boolean> {
    try {
      const { error } = await supabase
        .from('enrollments')
        .insert({
          user_id: userId,
          course_id: courseId,
          joining_year: joiningYear,
          role
        });

      if (error) throw error;
      return true;
    } catch (error) {
      console.error('Enroll user error:', error);
      return false;
    }
  }

  static async getUserEnrollments(userId: string): Promise<Enrollment[]> {
    try {
      const { data, error } = await supabase
        .from('enrollments')
        .select('*')
        .eq('user_id', userId)
        .order('enrolled_at', { ascending: false });

      if (error) throw error;
      return data || [];
    } catch (error) {
      console.error('Get user enrollments error:', error);
      return [];
    }
  }

  static async getUserRole(userId: string, courseId: string): Promise<string | null> {
    try {
      const { data, error } = await supabase
        .from('enrollments')
        .select('role')
        .eq('user_id', userId)
        .eq('course_id', courseId)
        .single();

      if (error) throw error;
      return data?.role || null;
    } catch (error) {
      console.error('Get user role error:', error);
      return null;
    }
  }

  // ── Unit Management ────────────────────────────────────────────────────
  
  static async getUnitsByPeriod(periodId: string): Promise<Unit[]> {
    try {
      const { data, error } = await supabase
        .from('units')
        .select('*')
        .eq('period_id', periodId)
        .order('code');

      if (error) throw error;
      return data || [];
    } catch (error) {
      console.error('Get units by period error:', error);
      return [];
    }
  }

  static async createUnit(unit: Omit<Unit, 'id' | 'createdAt'>): Promise<Unit | null> {
    try {
      const { data, error } = await supabase
        .from('units')
        .insert(unit)
        .select('*')
        .single();

      if (error) throw error;
      return data;
    } catch (error) {
      console.error('Create unit error:', error);
      return null;
    }
  }

  // ── Channel Management ──────────────────────────────────────────────────
  
  static async getChannelsByCourse(courseId: string): Promise<Channel[]> {
    try {
      const { data, error } = await supabase
        .from('channels')
        .select('*')
        .eq('course_id', courseId)
        .eq('is_active', true)
        .order('created_at');

      if (error) throw error;
      return data || [];
    } catch (error) {
      console.error('Get channels by course error:', error);
      return [];
    }
  }

  static async getChannelsByPeriod(periodId: string): Promise<Channel[]> {
    try {
      const { data, error } = await supabase
        .from('channels')
        .select('*')
        .eq('period_id', periodId)
        .eq('is_active', true)
        .order('created_at');

      if (error) throw error;
      return data || [];
    } catch (error) {
      console.error('Get channels by period error:', error);
      return [];
    }
  }

  static async createChannel(channel: Omit<Channel, 'id' | 'createdAt'>): Promise<Channel | null> {
    try {
      const { data, error } = await supabase
        .from('channels')
        .insert(channel)
        .select('*')
        .single();

      if (error) throw error;
      return data;
    } catch (error) {
      console.error('Create channel error:', error);
      return null;
    }
  }

  // ── Compatibility Methods (for old components) ──────────────────────
  
  static async getAcademicConfig(courseId: string): Promise<any> {
    try {
      // For compatibility with old components, return basic config
      const course = await this.getCourseById(courseId);
      if (!course) return null;

      return {
        id: courseId,
        courseId: courseId,
        institutionId: 'default',
        name: course.name,
        type: 'SEMESTER' as const,
        numberOfPeriods: 2,
        periodNames: ['First Semester', 'Second Semester'],
        startMonth: 8, // August
        academicYearStartMonth: 8, // August
        hasGroups: false, // Simplified - no complex groups
        groupLabel: 'Group'
      };
    } catch (error) {
      console.error('Get academic config error:', error);
      return null;
    }
  }

  // ── Utility Functions ────────────────────────────────────────────────────
  
  static isValidUUID(uuid: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uuid);
  }

  static resolveCourseUuid(courseCode: string): string | null {
    // In the new schema, course codes are simple strings
    // This function might not be needed anymore
    return courseCode;
  }
}
