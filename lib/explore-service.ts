import { supabase } from './supabase-client';

export interface ClassMember {
  id: string;
  full_name: string;
  email: string;
  role: 'student' | 'class_rep';
  enrolled_at: string;
}

export interface CourseInfo {
  id: string;
  name: string;
  faculty: string;
  department: string;
  member_count: number;
  created_at: string;
}

export interface ExploreStats {
  totalClasses: number;
  totalStudents: number;
  totalClassReps: number;
  totalUnits: number;
  totalFiles: number;
}

export interface ExploreData {
  stats: ExploreStats;
  classMembers: ClassMember[];
  availableCourses: CourseInfo[];
}

export class ExploreService {
  /**
   * Get user's classmates with real names and emails
   */
  static async getClassMembers(userId: string): Promise<ClassMember[]> {
    try {
      console.log('[ExploreService] getClassMembers: userId', userId);
      const { data: enrollments, error: enrolErr } = await supabase
        .from('class_enrollments')
        .select('class_id')
        .eq('user_id', userId)
        .eq('is_active', true);

      console.log('[ExploreService] enrollments:', enrollments, 'error:', enrolErr);

      if (!enrollments || enrollments.length === 0) {
        console.log('[ExploreService] no enrollments found, falling back to global users');
        const { data: users, error: userError } = await supabase
          .from('users')
          .select('id, full_name, email, role')
          .eq('is_active', true)
          .neq('id', userId)
          .limit(50);

        if (userError) {
          console.error('[ExploreService] Global users query error:', userError);
          return [];
        }

        return (users || []).map((u: any) => ({
          id: u.id,
          full_name: u.full_name || 'Study partner',
          email: u.email || '',
          role: u.role === 'class_rep' ? 'class_rep' : 'student',
          enrolled_at: new Date().toISOString(),
        }));
      }

      const classId = enrollments[0].class_id;
      console.log('[ExploreService] using class_id:', classId);

      // Step 1: get enrollment user_ids
      const { data: enrollList, error: enrolError } = await supabase
        .from('class_enrollments')
        .select('user_id, role, joined_at')
        .eq('class_id', classId)
        .eq('is_active', true)
        .neq('user_id', userId);

      if (enrolError) {
        console.error('[ExploreService] Enrollments query error:', enrolError);
        return [];
      }

      if (!enrollList || enrollList.length === 0) {
        console.log('[ExploreService] no other members found');
        return [];
      }

      // Step 2: fetch user profiles
      const uids = enrollList.map((e: any) => e.user_id);
      const { data: userProfiles, error: userError } = await supabase
        .from('users')
        .select('id, full_name, email')
        .in('id', uids);

      if (userError) {
        console.error('[ExploreService] Users query error:', userError);
        return [];
      }

      // Step 3: merge
      const userMap = new Map((userProfiles || []).map((u: any) => [u.id, u]));
      const result = enrollList.map((e: any) => {
        const u = userMap.get(e.user_id) || {};
        return {
          id: e.user_id,
          full_name: u.full_name || 'Unknown',
          email: u.email || '',
          role: e.role || 'student',
          enrolled_at: e.joined_at || new Date().toISOString(),
        };
      });
      console.log('[ExploreService] returning', result.length, 'members');
      return result;
    } catch (error) {
      console.error('[ExploreService] Error fetching class members:', error);
      return [];
    }
  }

  static async getAllUsers(userId: string): Promise<ClassMember[]> {
    try {
      const { data, error } = await supabase
        .from('users')
        .select('id, full_name, email, role, created_at')
        .eq('is_active', true)
        .neq('id', userId)
        .order('created_at', { ascending: false })
        .limit(100);

      if (error) throw error;

      return (data || []).map((u: any) => ({
        id: u.id,
        full_name: u.full_name || 'Study partner',
        email: u.email || '',
        role: u.role === 'class_rep' ? 'class_rep' : 'student',
        enrolled_at: u.created_at || new Date().toISOString(),
      }));
    } catch (error) {
      console.error('[ExploreService] Error fetching all users:', error);
      return [];
    }
  }

  /**
   * Get available courses for exploration
   */
  static async getAvailableCourses(): Promise<CourseInfo[]> {
    try {
      const { data: courses, error } = await supabase
        .from('classes')
        .select(`
          id,
          code,
          name,
          course_name,
          created_at,
          class_enrollments (count)
        `)
        .order('created_at', { ascending: false })
        .limit(20);

      if (error) {
        console.error('[ExploreService] Error fetching courses:', error);
        return [];
      }

      return (courses ?? []).map((course: any) => ({
        id: course.id,
        name: course.name || course.course_name || 'Unknown Course',
        faculty: course.course_name || 'General',
        department: course.course_name || 'General',
        member_count: course.class_enrollments?.[0]?.count ?? 0,
        created_at: course.created_at,
      }));
    } catch (error) {
      console.error('[ExploreService] Error fetching available courses:', error);
      return [];
    }
  }

  /**
   * Get comprehensive explore data
   */
  static async getExploreData(userId: string): Promise<ExploreData> {
    try {
      const [stats, classMembers, availableCourses] = await Promise.all([
        this.getPlatformStats(),
        this.getClassMembers(userId),
        this.getAvailableCourses(),
      ]);

      return { stats, classMembers, availableCourses };
    } catch (error) {
      console.error('[ExploreService] Error fetching explore data:', error);
      return {
        stats: {
          totalClasses: 0,
          totalStudents: 0,
          totalClassReps: 0,
          totalUnits: 0,
          totalFiles: 0,
        },
        classMembers: [],
        availableCourses: [],
      };
    }
  }

  /**
   * Get platform statistics
   */
  static async getPlatformStats(): Promise<ExploreStats> {
    try {
      const [classCount, studentCount, classRepCount, unitCount, fileCount] = await Promise.all([
        supabase.from('classes').select('*', { count: 'exact', head: true }),
        supabase.from('users').select('*', { count: 'exact', head: true }).eq('role', 'student'),
        supabase.from('users').select('*', { count: 'exact', head: true }).eq('role', 'class_rep'),
        supabase.from('units').select('*', { count: 'exact', head: true }).eq('is_active', true),
        supabase.from('files').select('*', { count: 'exact', head: true }),
      ]);

      return {
        totalClasses: classCount.count ?? 0,
        totalStudents: studentCount.count ?? 0,
        totalClassReps: classRepCount.count ?? 0,
        totalUnits: unitCount.count ?? 0,
        totalFiles: fileCount.count ?? 0,
      };
    } catch (error) {
      console.error('[ExploreService] Error fetching platform stats:', error);
      return {
        totalClasses: 0,
        totalStudents: 0,
        totalClassReps: 0,
        totalUnits: 0,
        totalFiles: 0,
      };
    }
  }
}
