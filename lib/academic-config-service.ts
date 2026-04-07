// Academic Configuration Service v2.0
// Simplified structure with period management by Class Reps

import { storage } from './storage'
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

export interface AcademicYear {
  id: string
  courseId: string
  startYear: number
  endYear: number
  year: number
  isActive: boolean
  periods: AcademicPeriod[]
}

export interface AcademicConfig {
  id: string
  courseId: string
  institutionId: string
  name: string
  type: 'SEMESTER' | 'TRIMESTER' | 'QUARTER'
  numberOfPeriods: number
  periodNames: string[]
  startMonth: number
  academicYearStartMonth: number
  hasGroups: boolean
  groupLabel: string
}

export interface StudentAcademicInfo {
  joiningYear: number
  intakeMonth: string
  currentYear: number
  currentSemester: string
  currentPeriodId?: string
  currentPeriod?: string
  selectedAcademicYear: string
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
      const { data, error } = await supabase
        .from('courses')
        .select('id, code, name, description, duration')
        .order('code');

      if (error) throw error;

      const courses = data || [];
      // Save to storage for offline use
      if (courses.length > 0) {
        await storage.saveData('AVAILABLE_COURSES', courses);
      }
      return courses;
    } catch (error) {
      console.error('Get all courses error:', error);
      // Fallback to storage
      const cached = await storage.getData<Course[]>('AVAILABLE_COURSES');
      return cached || [];
    }
  }

  static async getCourseById(courseId: string): Promise<Course | null> {
    try {
      const { data, error } = await supabase
        .from('courses')
        .select('id, code, name, description, duration')
        .eq('id', courseId)
        .single();

      if (error) throw error;
      return data;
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

  static async getAllAcademicPeriods(courseId: string, joiningYear: number): Promise<AcademicPeriod[]> {
    try {
      const { data, error } = await supabase
        .from('academic_periods')
        .select('*')
        .eq('course_id', courseId)
        .eq('joining_year', joiningYear)
        .order('sequence', { ascending: false });

      if (error) throw error;
      return data || [];
    } catch (error) {
      console.error('Get all academic periods error:', error);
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
        .upsert({
          course_id: courseId,
          joining_year: joiningYear,
          name,
          slug,
          sequence,
          start_date: startDate,
          end_date: endDate,
          is_active: true,
          is_archived: false,
          created_by: createdBy,
          updated_at: new Date().toISOString()
        }, {
          onConflict: 'course_id,joining_year,slug'
        })
        .select('*')
        .single();

      if (error) throw error;
      return data;
    } catch (error) {
      console.error('Create/Update academic period error:', error);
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

  static async archiveOtherActivePeriods(courseId: string, joiningYear: number, currentPeriodId: string): Promise<boolean> {
    try {
      const { error } = await supabase
        .from('academic_periods')
        .update({
          is_active: false,
          is_archived: true,
          updated_at: new Date().toISOString()
        })
        .eq('course_id', courseId)
        .eq('joining_year', joiningYear)
        .neq('id', currentPeriodId);

      if (error) throw error;
      return true;
    } catch (error) {
      console.error('Archive other periods error:', error);
      return false;
    }
  }

  // ── Student Academic Info Management ────────────────────────────────────────

  static async saveStudentAcademicInfo(userId: string, academicInfo: StudentAcademicInfo): Promise<boolean> {
    try {
      console.log('💾 Saving academic info:', academicInfo);

      // First check if there's existing active academic info for this user
      const { data: existingInfo, error: checkError } = await supabase
        .from('student_academic_info')
        .select('id')
        .eq('user_id', userId)
        .eq('is_archived', false)
        .maybeSingle();

      if (checkError) throw checkError;

      let result;
      if (existingInfo) {
        // Update existing record
        result = await supabase
          .from('student_academic_info')
          .update({
            course_id: academicInfo.course.id,
            course_code: academicInfo.course.name.split(' ')[0] || academicInfo.course.name,
            course_name: academicInfo.course.name,
            joining_year: academicInfo.joiningYear,
            current_year: academicInfo.currentYear,
            current_period_id: academicInfo.currentPeriodId,
            group_name: academicInfo.selectedGroup,
            updated_at: new Date().toISOString()
          })
          .eq('id', existingInfo.id);
      } else {
        // Insert new record
        result = await supabase
          .from('student_academic_info')
          .insert({
            user_id: userId,
            course_id: academicInfo.course.id,
            course_code: academicInfo.course.name.split(' ')[0] || academicInfo.course.name,
            course_name: academicInfo.course.name,
            joining_year: academicInfo.joiningYear,
            current_year: academicInfo.currentYear,
            current_period_id: academicInfo.currentPeriodId,
            group_name: academicInfo.selectedGroup,
            is_archived: false,
          });
      }

      if (result.error) throw result.error;

      // Save to storage for offline use
      await storage.saveData('ACADEMIC_INFO', academicInfo);

      console.log('✅ Academic info saved successfully');
      return true;
    } catch (error) {
      console.error('❌ Save student academic info error:', error);
      return false;
    }
  }

  static async updateCohortCurrentYear(courseId: string, joiningYear: number, newYear: number): Promise<boolean> {
    try {
      const { error } = await supabase
        .from('student_academic_info')
        .update({ current_year: newYear, updated_at: new Date().toISOString() })
        .eq('course_id', courseId)
        .eq('joining_year', joiningYear);

      if (error) throw error;
      return true;
    } catch (error) {
      console.error('Update cohort current year error:', error);
      return false;
    }
  }

  static async updateCohortGroupName(courseId: string, joiningYear: number, oldGroup: string, newGroup: string): Promise<boolean> {
    try {
      const { error } = await supabase
        .from('student_academic_info')
        .update({ group_name: newGroup, updated_at: new Date().toISOString() })
        .eq('course_id', courseId)
        .eq('joining_year', joiningYear)
        .eq('group_name', oldGroup);

      if (error) throw error;
      return true;
    } catch (error) {
      console.error('Update cohort group name error:', error);
      return false;
    }
  }

  static async updateCohortCurrentPeriod(courseId: string, joiningYear: number, periodId: string): Promise<boolean> {
    try {
      const { error } = await supabase
        .from('student_academic_info')
        .update({ current_period_id: periodId, updated_at: new Date().toISOString() })
        .eq('course_id', courseId)
        .eq('joining_year', joiningYear);

      if (error) throw error;
      return true;
    } catch (error) {
      console.error('Update cohort current period error:', error);
      return false;
    }
  }

  static async getStudentAcademicInfo(userId: string): Promise<StudentAcademicInfo | null> {
    try {
      const { data } = await supabase
        .from('student_academic_info')
        .select(`
          user_id,
          course_id,
          course_code,
          course_name,
          joining_year,
          current_year,
          current_period_id,
          group_name,
          created_at,
          academic_periods!inner(
            intake_month,
            semester
          )
        `)
        .eq('user_id', userId)
        .eq('is_archived', false)  // ← only active academic info
        .maybeSingle();

      if (!data) {
        // Try fallback if no data from DB (could be offline or just no info)
        return await storage.getData<StudentAcademicInfo>('ACADEMIC_INFO');
      }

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

      const info: StudentAcademicInfo = {
        joiningYear: data.joining_year,
        intakeMonth: data.academic_periods?.[0]?.intake_month || 'January', // Default for backward compatibility
        currentYear: data.current_year,
        currentSemester: data.academic_periods?.[0]?.semester || 'First Semester', // Default for backward compatibility
        currentPeriodId: data.current_period_id,
        currentPeriod: currentPeriod || 'Not Set',
        selectedAcademicYear: `year-${data.joining_year}`, // Default to joining year
        selectedGroup: data.group_name || 'General Class',
        course: {
          id: data.course_id,
          name: data.course_name,
          duration: 4, // Default duration
        },
      };

      // Sync to storage
      await storage.saveData('ACADEMIC_INFO', info);

      return info;
    } catch (error) {
      console.error('Get student academic info error:', error);
      // Fallback to storage
      return await storage.getData<StudentAcademicInfo>('ACADEMIC_INFO');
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
      // NOTE: Do NOT use upsert here.
      // Upsert would silently overwrite the is_active / lifecycle fields.
      // For NEW enrollments (first time or after course change via CourseChangeService),
      // we always INSERT a fresh row. CourseChangeService handles the soft-end of the old row.
      const { error } = await supabase
        .from('enrollments')
        .insert({
          user_id: userId,
          course_id: courseId,
          joining_year: joiningYear,
          role,
          is_active: true,
        });

      if (error) {
        // Handle duplicate active enrollment gracefully
        if (error.code === '23505') {
          console.warn('[AcademicConfig] enrollUser: active enrollment already exists, skipping insert.');
          return true;
        }
        throw error;
      }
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

  static async getAcademicYears(courseId: string): Promise<AcademicYear[]> {
    try {
      // Get all academic periods for this course, grouped by joining year
      let actualCourseId = courseId;

      // If courseId is not a UUID, try to find the course by code first
      if (!this.isValidUUID(courseId)) {
        const course = await this.getCourseByCode(courseId);
        if (course) {
          actualCourseId = course.id;
        }
      }

      const { data: periods, error } = await supabase
        .from('academic_periods')
        .select('*')
        .eq('course_id', actualCourseId)
        .order('joining_year', { ascending: true })
        .order('sequence', { ascending: true });

      if (error) throw error;

      // Group periods by joining year to create academic years
      const yearMap = new Map<number, AcademicPeriod[]>();
      periods?.forEach((period: any) => {
        if (!yearMap.has(period.joining_year)) {
          yearMap.set(period.joining_year, []);
        }
        yearMap.get(period.joining_year)!.push({
          id: period.id,
          courseId: period.course_id,
          joiningYear: period.joining_year,
          name: period.name,
          slug: period.slug,
          sequence: period.sequence,
          startDate: period.start_date,
          endDate: period.end_date,
          isActive: period.is_active,
          isArchived: period.is_archived,
          createdBy: period.created_by,
          createdAt: period.created_at
        });
      });

      // Convert to AcademicYear format
      const academicYears: AcademicYear[] = [];
      let yearCounter = 1;

      Array.from(yearMap.entries()).forEach(([joiningYear, yearPeriods]) => {
        academicYears.push({
          id: `year-${joiningYear}`,
          courseId: courseId,
          startYear: joiningYear,
          endYear: joiningYear + 1,
          year: yearCounter++,
          isActive: joiningYear === new Date().getFullYear(), // Current year is active
          periods: yearPeriods
        });
      });

      // If no academic years exist, create default ones
      if (academicYears.length === 0) {
        const currentYear = new Date().getFullYear();
        for (let i = 0; i < 4; i++) {
          const year = currentYear - 3 + i;
          academicYears.push({
            id: `year-${year}`,
            courseId: courseId,
            startYear: year,
            endYear: year + 1,
            year: i + 1,
            isActive: year === currentYear,
            periods: [
              {
                id: `00000000-0000-0000-0000-${year}sem10000`.substring(0, 36),
                courseId: courseId,
                joiningYear: year,
                name: 'First Semester',
                slug: 'first-semester',
                sequence: 1,
                isActive: true,
                isArchived: false,
                createdBy: '',
                createdAt: new Date().toISOString()
              },
              {
                id: `00000000-0000-0000-0000-${year}sem20000`.substring(0, 36),
                courseId: courseId,
                joiningYear: year,
                name: 'Second Semester',
                slug: 'second-semester',
                sequence: 2,
                isActive: true,
                isArchived: false,
                createdBy: '',
                createdAt: new Date().toISOString()
              }
            ]
          });
        }
      }

      return academicYears;
    } catch (error) {
      console.error('Get academic years error:', error);
      return [];
    }
  }

  static async getAvailableGroups(courseId: string, periodId?: string, joiningYear?: number): Promise<string[]> {
    try {
      // In the simplified schema, groups are just strings in student_academic_info
      // We'll return a default set of groups
      const defaultGroups = ['Group A', 'Group B', 'Group C', 'Group D', 'Group E'];

      let actualCourseId = courseId;

      // If courseId is not a UUID, try to find the course by code first
      if (!this.isValidUUID(courseId)) {
        const course = await this.getCourseByCode(courseId);
        if (course) {
          actualCourseId = course.id;
        }
      }

      // Try to get existing groups from student academic info
      let query = supabase
        .from('student_academic_info')
        .select('group_name')
        .eq('course_id', actualCourseId);

      if (joiningYear) {
        query = query.eq('joining_year', joiningYear);
      }

      const { data, error } = await query;

      if (error) throw error;

      // Extract unique group names
      const existingGroups = data?.map((item: any) => item.group_name).filter(Boolean) || [];
      const uniqueGroups = Array.from(new Set([...existingGroups, ...defaultGroups]));

      return uniqueGroups;
    } catch (error) {
      console.error('Get available groups error:', error);
      return ['Group A', 'Group B', 'Group C', 'Group D', 'Group E'];
    }
  }

  static async getAcademicConfig(courseId: string): Promise<any> {
    try {
      // For compatibility with old components, return basic config
      let course = null;

      // Try to get course by ID (UUID) first
      if (this.isValidUUID(courseId)) {
        course = await this.getCourseById(courseId);
      }

      // If not found, try to get by code (for backward compatibility)
      if (!course) {
        course = await this.getCourseByCode(courseId);
      }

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
