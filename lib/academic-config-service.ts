// Academic Configuration Service
// Handles flexible academic structures and configurations

import { createClient } from '@supabase/supabase-js'
import { supabase } from './supabase-client'

// Create a non-typed supabase client for this specific query to avoid type recursion
const supabaseUntyped = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://your-project.supabase.co',
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || 'your-anon-key'
)

export interface AcademicConfig {
  id: string
  institutionId: string
  courseId?: string
  name: string
  type: 'SEMESTER' | 'TRIMESTER' | 'QUARTER' | 'CUSTOM'
  numberOfPeriods: number
  periodNames: string[]
  startMonth: number // 0-11 (January = 0)
  academicYearStartMonth: number // When academic year starts
  hasGroups: boolean
  groupLabel: string // e.g., "Group", "Stream", "Section"
}

export interface AcademicPeriod {
  id: string
  configId: string
  name: string
  sequence: number
  startDate?: Date
  endDate?: Date
  isActive: boolean
}

export interface AcademicYear {
  id: string
  year: number
  startYear: number
  endYear: number
  isActive: boolean
  periods: AcademicPeriod[]
}

export interface StudentAcademicInfo {
  joiningYear: number
  currentYear: number
  currentPeriod: string
  selectedAcademicYear: string
  selectedGroup?: string
  course: {
    id: string
    name: string
    duration: number // in years
  }
}


export class AcademicConfigService {
  private static async resolveCourseUuid(courseId: string): Promise<string | null> {
    if (!courseId) return null;
    if (this.isValidUUID(courseId)) return courseId;

    const { data: courseData, error: courseError } = await supabaseUntyped
      .from('courses')
      .select('id')
      .eq('code', courseId)
      .maybeSingle();

    if (courseError) {
      console.error('Course lookup error:', courseError);
      return null;
    }

    return (courseData as any)?.id ?? null;
  }

  /**
   * Get academic configuration for a course/institution
   */
  static async getAcademicConfig(courseId?: string, institutionId?: string): Promise<AcademicConfig | null> {
    try {
      let query = supabaseUntyped
        .from('academic_configs')
        .select('*');

      if (courseId) {
        const courseUuid = await this.resolveCourseUuid(courseId);
        if (courseUuid) {
          query = query.eq('course_id', courseUuid);
        }
      }

      if (institutionId) {
        query = query.eq('institution_id', institutionId);
      }

      const { data, error } = await query.maybeSingle();

      if (error) {
        console.error('Get academic config error:', error);
        throw error;
      }

      if (!data) {
        return this.getDefaultConfig();
      }

      const config: AcademicConfig = {
        id: (data as any).id,
        institutionId: (data as any).institution_id,
        courseId: courseId,
        name: (data as any).name,
        type: (data as any).type,
        numberOfPeriods: (data as any).number_of_periods,
        periodNames: (data as any).period_names,
        startMonth: (data as any).start_month,
        academicYearStartMonth: (data as any).academic_year_start_month,
        hasGroups: (data as any).has_groups,
        groupLabel: (data as any).group_label
      };

      console.log(`✅ Retrieved academic config from database for ${courseId}`);
      return config;
    } catch (error) {
      console.error('Get academic config error:', error);
      return this.getDefaultConfig();
    }
  }

  /**
   * Get default academic configuration with groups enabled
   */
  static getDefaultConfigWithGroups(): AcademicConfig {
    return {
      id: 'default',
      institutionId: 'default',
      name: 'Semester System',
      type: 'SEMESTER',
      numberOfPeriods: 2,
      periodNames: ['First Semester', 'Second Semester'],
      startMonth: 8, // September
      academicYearStartMonth: 8, 
      hasGroups: true, // Enable groups for onboarding
      groupLabel: 'Group'
    }
  }

  /**
   * Get default academic configuration
   */
  static getDefaultConfig(): AcademicConfig {
    return {
      id: 'default',
      institutionId: 'default',
      name: 'Semester System',
      type: 'SEMESTER',
      numberOfPeriods: 2,
      periodNames: ['First Semester', 'Second Semester'],
      startMonth: 8, // September
      academicYearStartMonth: 8, 
      hasGroups: false,
      groupLabel: 'Group'
    }
  }

  /**
   * Get available academic years for a course
   * Queries the database for academic years and periods
   */
  static async getAcademicYears(courseId?: string): Promise<AcademicYear[]> {
    try {
      if (!courseId) {
        throw new Error('Course ID is required to get academic years');
      }

      const courseUuid = await this.resolveCourseUuid(courseId);
      if (!courseUuid) return [];

      // Get academic years with their periods
      const { data, error } = await supabaseUntyped
        .from('academic_years')
        .select(`
          *,
          academic_periods(*)
        `)
        .eq('course_id', courseUuid)
        .order('year', { ascending: false });

      if (error) {
        console.error('Get academic years error:', error);
        throw error;
      }

      if (!data || data.length === 0) {
        console.error('No academic years found for course:', courseId);
        return [];
      }

      const years: AcademicYear[] = data.map((year: any) => ({
        id: year.id,
        year: year.year,
        startYear: year.start_year,
        endYear: year.end_year,
        isActive: year.is_active,
        periods: year.academic_periods?.map((period: any) => ({
          id: period.id,
          configId: period.config_id,
          name: period.name,
          sequence: period.sequence,
          startDate: period.start_date ? new Date(period.start_date) : undefined,
          endDate: period.end_date ? new Date(period.end_date) : undefined,
          isActive: period.is_active
        })) || []
      }));

      console.log(`✅ Retrieved ${years.length} academic years from database for ${courseId}`);
      return years;
    } catch (error) {
      console.error('Get academic years error:', error);
      return [];
    }
  }

  /**
   * Check if a string is a valid UUID
   */
  static isValidUUID(uuid: string): boolean {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    const isValid = uuidRegex.test(uuid);
    console.log('UUID validation check:', { uuid, isValid });
    return isValid;
  }

  /**
   * Get default academic years
   */
  static getDefaultAcademicYears(): AcademicYear[] {
    const currentYear = new Date().getFullYear();
    const years: AcademicYear[] = [];
    
    for (let i = 0; i < 4; i++) {
      const year = currentYear - i;
      years.push({
        id: `year-${year}`,
        year,
        startYear: year,
        endYear: year + 1,
        isActive: i === 0, // Current year is active
        periods: [
          {
            id: `${year}-sem1`,
            configId: 'default',
            name: 'First Semester',
            sequence: 1,
            isActive: i === 0
          },
          {
            id: `${year}-sem2`,
            configId: 'default',
            name: 'Second Semester',
            sequence: 2,
            isActive: false
          }
        ]
      });
    }
    
    return years;
  }

  /**
   * Get available groups for a course/period
   * Groups are managed by class reps/admins and stored in database
   */
  static async getAvailableGroups(courseId?: string, periodId?: string, joiningYear?: number): Promise<string[]> {
    try {
      console.log('getAvailableGroups called with:', { courseId, periodId });
      
      if (!courseId) {
        throw new Error('Course ID is required to get available groups');
      }

      const courseUuid = await this.resolveCourseUuid(courseId);
      if (!courseUuid) return ['General Class'];

      const { data: courseData, error: courseError } = await supabaseUntyped
        .from('courses')
        .select('*')
        .eq('id', courseUuid)
        .maybeSingle();

      if (courseError) {
        console.error('Course lookup error:', courseError);
        return ['General Class'];
      }

      const course = courseData as any;
      
      // Check if course has groups enabled
      if (!course?.has_groups) {
        console.log(`✅ Course ${courseId} has no groups, returning general class`);
        return ['General Class'];
      }

      // If course has groups, get groups from database
      let groupsQuery = supabaseUntyped
        .from('course_groups')
        .select('name')
        .eq('course_id', course.id)
        .eq('is_active', true);

      if (joiningYear) {
        groupsQuery = groupsQuery.eq('joining_year', joiningYear);
      }

      const { data: groupsData, error: groupsError } = await groupsQuery.order('name');

      if (groupsError) {
        console.error('Get groups error:', groupsError);
        throw groupsError;
      }

      if (!groupsData || groupsData.length === 0) {
        // Fallback to course initials if no groups exist yet
        const courseInitials = courseId.toUpperCase();
        const fallbackGroups = [`${courseInitials}-General`];
        console.log(`✅ No groups found for ${courseId}, returning fallback:`, fallbackGroups);
        return fallbackGroups;
      }

      const groups = groupsData.map((group: any) => group.name);
      console.log(`✅ Retrieved ${groups.length} groups for ${courseId}:`, groups);
      return groups;
      
    } catch (error) {
      console.error('Get available groups error:', error);
      
      // Final fallback to course initials
      if (courseId) {
        const courseInitials = courseId.toUpperCase();
        const fallbackGroups = [`${courseInitials}-General`];
        console.log(`✅ Error fallback for ${courseId}:`, fallbackGroups);
        return fallbackGroups;
      }
      
      return ['General Class'];
    }
  }

  /**
   * Save student's academic information
   */
  static async saveStudentAcademicInfo(
    userId: string,
    academicInfo: StudentAcademicInfo
  ): Promise<boolean> {
    try {
      const { error } = await supabase
        .from('student_academic_info')
        .upsert({
          user_id: userId,
          joining_year: academicInfo.joiningYear,
          current_year: academicInfo.currentYear,
          current_period: academicInfo.currentPeriod,
          selected_academic_year: academicInfo.selectedAcademicYear,
          selected_group: academicInfo.selectedGroup,
          course_id: academicInfo.course.id,
          updated_at: new Date().toISOString()
        })

      if (error) throw error
      return true
    } catch (error) {
      console.error('Save student academic info error:', error)
      return false
    }
  }

  /**
   * Get student's academic information
   * Returns null if no academic info exists (no fallbacks)
   */
  static async getStudentAcademicInfo(userId: string): Promise<StudentAcademicInfo | null> {
    try {
      const { data, error } = await supabaseUntyped
        .from('student_academic_info')
        .select(`
          id,
          user_id,
          joining_year,
          current_year,
          current_period,
          selected_academic_year,
          selected_group,
          course_id,
          courses(id, code, name, duration)
        `)
        .eq('user_id', userId)
        .maybeSingle();

      if (error) {
        console.error('Get student academic info error:', error);
        throw error;
      }

      if (!data) {
        console.log('No academic info found for user:', userId);
        return null;
      }

      const academicInfo = data as any;
      
      return {
        joiningYear: academicInfo.joining_year,
        currentYear: academicInfo.current_year,
        currentPeriod: academicInfo.current_period,
        selectedAcademicYear: academicInfo.selected_academic_year,
        selectedGroup: academicInfo.selected_group,
        course: {
          id: academicInfo.courses?.id || academicInfo.course_id,
          name: academicInfo.courses?.name || 'Unknown Course',
          duration: academicInfo.courses?.duration || 4
        }
      };
    } catch (error) {
      console.error('Get student academic info error:', error);
      throw error; // Re-throw instead of returning null
    }
  }

  /**
   * Calculate expected academic year based on joining year and current year
   */
  static calculateExpectedAcademicYear(
    joiningYear: number,
    currentYear: number,
    courseDuration: number
  ): number {
    const yearsInCourse = currentYear - joiningYear
    const expectedYear = Math.min(Math.max(0, yearsInCourse), courseDuration - 1)
    return expectedYear
  }

  /**
   * Get current academic period based on date configuration
   */
  static getCurrentPeriod(config: AcademicConfig, date: Date = new Date()): AcademicPeriod | null {
    const currentMonth = date.getMonth()
    const monthsPerPeriod = 12 / config.numberOfPeriods
    const monthsSinceStart = (currentMonth - config.startMonth + 12) % 12
    const periodIndex = Math.floor(monthsSinceStart / monthsPerPeriod)
    
    return {
      id: `current-${periodIndex}`,
      configId: config.id,
      name: config.periodNames[periodIndex] || `Period ${periodIndex + 1}`,
      sequence: periodIndex + 1,
      isActive: true
    }
  }

  /**
   * Generate academic years range for visual representation in "The Tree"
   */
  static generateAcademicYearRange(
    startYear: number,
    endYear: number,
    config: AcademicConfig
  ): AcademicYear[] {
    const years: AcademicYear[] = []
    
    for (let year = startYear; year <= endYear; year++) {
      const periods: AcademicPeriod[] = []
      
      for (let i = 0; i < config.numberOfPeriods; i++) {
        periods.push({
          id: `${year}-${i}`,
          configId: config.id,
          name: config.periodNames[i] || `Period ${i + 1}`,
          sequence: i + 1,
          isActive: false
        })
      }
      
      years.push({
        id: `year-${year}`,
        year,
        startYear: year,
        endYear: year + 1,
        isActive: year === new Date().getFullYear(),
        periods
      })
    }
    
    return years
  }
}

export default AcademicConfigService