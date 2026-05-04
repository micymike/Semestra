// Explore Service
// Fetches data for the explore tab from Supabase
// Features: Class members discovery, course exploration, study partner matching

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

export interface StudyPartner {
  id: string;
  full_name: string;
  email: string;
  shared_classes: string[];
  shared_units: string[];
  compatibility_score: number;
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
  studyPartners: StudyPartner[];
}

export class ExploreService {
  /**
   * Find study partners based on shared classes and units
   */
  static async findStudyPartners(userId: string): Promise<StudyPartner[]> {
    try {
      // Get user's enrollments
      const { data: userEnrollments } = await supabase
        .from('class_enrollments')
        .select('class_id')
        .eq('user_id', userId)
        .eq('is_active', true);

      if (!userEnrollments || userEnrollments.length === 0) return [];

      const userClassIds = userEnrollments.map((e) => e.class_id);

      // Get other users in the same classes (simplified approach)
      const { data: potentialPartners, error } = await supabase
        .from('class_enrollments')
        .select(`
          user_id,
          class_id
        `)
        .in('class_id', userClassIds)
        .eq('is_active', true)
        .neq('user_id', userId);

      if (error) {
        console.error('[ExploreService] Error fetching study partners:', error);
        return [];
      }

      if (!potentialPartners || potentialPartners.length === 0) return [];

      // Group by user and calculate compatibility
      const partnerMap = new Map<string, StudyPartner>();

      potentialPartners.forEach((partner: any) => {
        const partnerId = partner.user_id;

        if (!partnerMap.has(partnerId)) {
          partnerMap.set(partnerId, {
            id: partnerId,
            full_name: 'User ' + partnerId.slice(0, 8),
            email: '',
            shared_classes: [],
            shared_units: [],
            compatibility_score: 0,
          });
        }

        const partnerData = partnerMap.get(partnerId)!;
        partnerData.shared_classes.push(partner.class_id);
        // Normalize score to a percentage out of a max of ~5 shared classes
        const raw = partnerData.shared_classes.length;
        partnerData.compatibility_score = Math.min(Math.round((raw / 5) * 100), 100);
      });

      return Array.from(partnerMap.values())
        .sort((a, b) => b.compatibility_score - a.compatibility_score)
        .slice(0, 10);
    } catch (error) {
      console.error('[ExploreService] Error finding study partners:', error);
      return [];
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

  /**
   * Get user's class members based on enrollment
   */
  static async getClassMembers(userId: string): Promise<ClassMember[]> {
    try {
      console.log('[ExploreService] Getting class members for user:', userId);

      // Step 1: get the user's active class
      const { data: enrollment, error: enrollmentError } = await supabase
        .from('class_enrollments')
        .select('class_id')
        .eq('user_id', userId)
        .eq('is_active', true)
        .maybeSingle();

      console.log('[ExploreService] User enrollment:', { enrollment, enrollmentError });

      if (!enrollment?.class_id) {
        console.log('[ExploreService] No class enrollment found for user:', userId);
        return [];
      }

      // Step 2: First, let's test if we can see ANY enrollments at all
      const { data: allEnrollmentsTest, error: testError } = await supabase
        .from('class_enrollments')
        .select('count')
        .eq('class_id', enrollment.class_id);

      console.log('[ExploreService] TOTAL enrollments test:', {
        count: allEnrollmentsTest?.[0]?.count ?? 0,
        error: testError,
        classId: enrollment.class_id,
      });

      // Step 3: get all other members in that class (simplified)
      const { data: members, error: membersError } = await supabase
        .from('class_enrollments')
        .select(`
          user_id
        `)
        .eq('class_id', enrollment.class_id)
        .eq('is_active', true)
        .neq('user_id', userId);

      console.log('[ExploreService] Class members fetched:', {
        count: members?.length ?? 0,
        error: membersError,
        classId: enrollment.class_id,
        currentUserId: userId,
        totalTestCount: allEnrollmentsTest?.[0]?.count ?? 0,
      });

      if (membersError) {
        console.error('[ExploreService] Members query error:', membersError);
        return [];
      }

      const formattedMembers: ClassMember[] = (members ?? [])
        .map((m: any) => ({
          id: m.user_id,
          full_name: 'User ' + m.user_id.slice(0, 8),
          email: '',
          role: 'student',
          enrolled_at: new Date().toISOString(), // Use current time as fallback
        }));

      console.log('[ExploreService] Formatted class members:', formattedMembers);
      return formattedMembers;
    } catch (error) {
      console.error('[ExploreService] Error fetching class members:', error);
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
   * Get available study groups for exploration
   */
  static async getAvailableStudyGroups(limit: number = 20): Promise<any[]> {
    try {
      const { data: groups, error } = await supabase
        .from('channels')
        .select(`
          id,
          name,
          description,
          type,
          created_at,
          members_count,
          units (
            id,
            name,
            code
          )
        `)
        .eq('type', 'study_group')
        .order('created_at', { ascending: false })
        .limit(limit);

      if (error) throw error;
      return groups ?? [];
    } catch (error) {
      console.error('[ExploreService] Error fetching available study groups:', error);
      throw error;
    }
  }

  /**
   * Get available resources for exploration
   */
  static async getAvailableResources(limit: number = 20): Promise<any[]> {
    try {
      const { data: resources, error } = await supabase
        .from('files')
        .select(`
          id,
          title,
          description,
          file_type,
          file_size,
          category,
          created_at,
          units (
            id,
            name,
            code
          ),
          users (
            id,
            full_name
          )
        `)
        .eq('ownership_scope', 'community')
        .order('created_at', { ascending: false })
        .limit(limit);

      if (error) throw error;
      return resources ?? [];
    } catch (error) {
      console.error('[ExploreService] Error fetching available resources:', error);
      throw error;
    }
  }

  /**
   * Get comprehensive explore data
   */
  static async getExploreData(userId: string): Promise<ExploreData> {
    try {
      const [stats, classMembers, availableCourses, studyPartners] = await Promise.all([
        this.getPlatformStats(),
        this.getClassMembers(userId),
        this.getAvailableCourses(),
        this.findStudyPartners(userId),
      ]);

      return { stats, classMembers, availableCourses, studyPartners };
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
        studyPartners: [],
      };
    }
  }
}