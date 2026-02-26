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
        .select('*')
        .order('created_at', { ascending: false }) // Get most recent first
        .limit(1); // Limit to 1 result to avoid PGRST116 error

      if (courseId) {
        const courseUuid = await this.resolveCourseUuid(courseId);
        if (courseUuid) {
          query = query.eq('course_id', courseUuid);
        } else {
          // If course UUID resolution fails, try without course filter
          console.warn('Course UUID resolution failed for:', courseId, 'using institution filter only');
        }
      }

      if (institutionId) {
        query = query.eq('institution_id', institutionId);
      }

      const { data, error } = await query;

      if (error) {
        console.error('Get academic config error:', error);
        throw error;
      }

      if (!data || data.length === 0) {
        return this.getDefaultConfig();
      }

      // Take the first (most recent) result
      const result = data[0];
      const config: AcademicConfig = {
        id: result.id,
        institutionId: result.institution_id,
        courseId: courseId,
        name: result.name,
        type: result.type,
        numberOfPeriods: result.number_of_periods,
        periodNames: result.period_names,
        startMonth: result.start_month,
        academicYearStartMonth: result.academic_year_start_month,
        hasGroups: result.has_groups,
        groupLabel: result.group_label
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
        isActive: i === 0,
        periods: [
          {
            id: `${year}-sem1`,
            configId: 'default',
            name: 'First Semester',
            sequence: 1,
            isActive: i === 0,
          },
          {
            id: `${year}-sem2`,
            configId: 'default',
            name: 'Second Semester',
            sequence: 2,
            isActive: false,
          },
        ],
      });
    }

    return years;
  }

  /**
   * Get available groups for a course/period.
   * - If course has no groups: returns ['General Class']
   * - If course has groups enabled but none exist yet: returns [] (prod-safe)
   */
  static async getAvailableGroups(courseId?: string, periodId?: string, joiningYear?: number): Promise<string[]> {
    try {
      console.log('getAvailableGroups called with:', { courseId, periodId });

      if (!courseId) throw new Error('Course ID is required to get available groups');

      const courseUuid = await this.resolveCourseUuid(courseId);
      if (!courseUuid) return [];

      const { data: courseData, error: courseError } = await supabaseUntyped
        .from('courses')
        .select('*')
        .eq('id', courseUuid)
        .maybeSingle();

      if (courseError) {
        console.error('Course lookup error:', courseError);
        return [];
      }

      const course = courseData as any;
      if (!course?.has_groups) return ['General Class'];

      const { data: groupsData, error: groupsError } = await supabaseUntyped
        .from('course_groups')
        .select('name')
        .eq('course_id', course.id)
        .eq('is_active', true);

      if (groupsError) {
        console.error('Groups lookup error:', groupsError);
        return [];
      }

      if (!groupsData || groupsData.length === 0) return [];
      return groupsData.map((g: any) => g.name);
    } catch (error) {
      console.error('Get available groups error:', error);
      return [];
    }
  }

  /**
   * Save student's academic information
   */
  static async saveStudentAcademicInfo(userId: string, academicInfo: StudentAcademicInfo): Promise<boolean> {
    try {
      const dataToSave = {
        user_id: userId,
        joining_year: academicInfo.joiningYear,
        current_year: academicInfo.currentYear,
        current_period: academicInfo.currentPeriod,
        selected_academic_year: academicInfo.selectedAcademicYear,
        selected_group: academicInfo.selectedGroup,
        course_id: academicInfo.course.id,
        updated_at: new Date().toISOString(),
      };

      console.log('📝 Data to save:', dataToSave);

      const { data, error } = await supabase
        .from('student_academic_info')
        .upsert(dataToSave as any, {
          onConflict: 'user_id' // Specify the column to use for conflict resolution
        });

      console.log('📊 Upsert result:', { data, error });

      if (error) {
        console.error('❌ Database error during upsert:', error);
        throw error;
      }

      console.log('✅ Successfully saved academic info to database!');
      return true;
    } catch (error) {
      console.error('❌ Save student academic info error:', error);
      return false;
    }
  }

  /**
   * Get student's academic information
   */
  static async getStudentAcademicInfo(userId: string): Promise<StudentAcademicInfo | null> {
    try {
      const { data, error } = await supabase
        .from('student_academic_info')
        .select(`
          id,
          user_id,
          joining_year,
          current_year,
          current_period,
          selected_academic_year,
          selected_group,
          course_id
        `)
        .eq('user_id', userId)
        .maybeSingle();

      if (error) throw error;
      if (!data) return null;

      const academicInfo = data as any;

      // Get course details separately since there's no foreign key relationship
      let courseDetails = null;
      if (academicInfo.course_id) {
        const { data: courseData, error: courseError } = await supabase
          .from('courses')
          .select('id, code, name, duration')
          .eq('id', academicInfo.course_id)
          .maybeSingle();

        if (!courseError && courseData) {
          courseDetails = courseData;
        }
      }

      return {
        joiningYear: academicInfo.joining_year,
        currentYear: academicInfo.current_year,
        currentPeriod: academicInfo.current_period,
        selectedAcademicYear: academicInfo.selected_academic_year,
        selectedGroup: academicInfo.selected_group,
        course: {
          id: courseDetails?.id || academicInfo.course_id,
          name: courseDetails?.name || 'Unknown Course',
          duration: courseDetails?.duration || 4,
        },
      };
    } catch (error) {
      console.error('Get student academic info error:', error);
      return null;
    }
  }

  /**
   * Calculate expected academic year based on joining year and current year
   */
  static calculateExpectedAcademicYear(joiningYear: number, currentYear: number, courseDuration: number): number {
    const yearsInCourse = currentYear - joiningYear;
    return Math.min(Math.max(0, yearsInCourse), courseDuration - 1);
  }

  /**
   * Get current academic period based on date configuration
   */
  static getCurrentPeriod(config: AcademicConfig, date: Date = new Date()): AcademicPeriod {
    const currentMonth = date.getMonth();
    const monthsPerPeriod = 12 / config.numberOfPeriods;
    const monthsSinceStart = (currentMonth - config.startMonth + 12) % 12;
    const periodIndex = Math.floor(monthsSinceStart / monthsPerPeriod);

    return {
      id: `current-${periodIndex}`,
      configId: config.id,
      name: config.periodNames[periodIndex] || `Period ${periodIndex + 1}`,
      sequence: periodIndex + 1,
      isActive: true,
    };
  }

  /**
   * Generate academic years range for visual representation in "The Tree"
   */
  static generateAcademicYearRange(startYear: number, endYear: number, config: AcademicConfig): AcademicYear[] {
    const years: AcademicYear[] = [];

    for (let year = startYear; year <= endYear; year++) {
      const periods: AcademicPeriod[] = [];
      for (let i = 0; i < config.numberOfPeriods; i++) {
        periods.push({
          id: `${year}-${i}`,
          configId: config.id,
          name: config.periodNames[i] || `Period ${i + 1}`,
          sequence: i + 1,
          isActive: false,
        });
      }

      years.push({
        id: `year-${year}`,
        year,
        startYear: year,
        endYear: year + 1,
        isActive: year === new Date().getFullYear(),
        periods,
      });
    }

    return years;
  }
}

export default AcademicConfigService