// Explore Service
// Fetches data for the explore tab from Supabase

import { supabase, SupabaseHelper } from './supabase-client';

export interface ExploreStats {
  totalCourses: number;
  totalStudyGroups: number;
  totalResources: number;
  totalUsers: number;
  activeUnits: number;
}

export interface ExploreActivity {
  id: string;
  title: string;
  time: string;
  type: "course_added" | "study_group_created" | "resource_uploaded" | "announcement" | "user_joined";
  metadata?: {
    courseId?: string;
    courseName?: string;
    groupId?: string;
    groupName?: string;
    resourceId?: string;
    resourceName?: string;
    authorName?: string;
    authorId?: string;
  };
}

export interface ExploreCategory {
  id: string;
  title: string;
  description: string;
  icon: string;
  count: number;
  route: string;
}

export interface ExploreData {
  stats: ExploreStats;
  recentActivities: ExploreActivity[];
  categories: ExploreCategory[];
}

export class ExploreService {
  /**
   * Get platform-wide statistics for the explore tab
   */
  static async getPlatformStats(): Promise<ExploreStats> {
    try {
      const stats: ExploreStats = {
        totalCourses: 0,
        totalStudyGroups: 0,
        totalResources: 0,
        totalUsers: 0,
        activeUnits: 0
      };

      // Get total courses
      const { count: coursesCount, error: coursesError } = await supabase
        .from('courses')
        .select('*', { count: 'exact', head: true });
      
      if (!coursesError && coursesCount) {
        stats.totalCourses = coursesCount;
      }

      // Get total study groups (using channels table)
      const { count: groupsCount, error: groupsError } = await supabase
        .from('channels')
        .select('*', { count: 'exact', head: true })
        .eq('type', 'study_group');
      
      if (!groupsError && groupsCount) {
        stats.totalStudyGroups = groupsCount;
      }

      // Get total resources (files)
      const { count: resourcesCount, error: resourcesError } = await supabase
        .from('files')
        .select('*', { count: 'exact', head: true });
      
      if (!resourcesError && resourcesCount) {
        stats.totalResources = resourcesCount;
      }

      // Get total users
      const { count: usersCount, error: usersError } = await supabase
        .from('users')
        .select('*', { count: 'exact', head: true })
        .eq('is_active', true);
      
      if (!usersError && usersCount) {
        stats.totalUsers = usersCount;
      }

      // Get active units
      const { count: unitsCount, error: unitsError } = await supabase
        .from('units')
        .select('*', { count: 'exact', head: true })
        .eq('is_active', true);
      
      if (!unitsError && unitsCount) {
        stats.activeUnits = unitsCount;
      }

      return stats;
    } catch (error) {
      console.error('[ExploreService] Error fetching platform stats:', error);
      throw error;
    }
  }

  /**
   * Get recent platform activities
   */
  static async getRecentActivities(limit: number = 10): Promise<ExploreActivity[]> {
    try {
      const activities: ExploreActivity[] = [];

      // Get recent announcements
      const { data: announcements, error: announcementsError } = await supabase
        .from('announcements')
        .select(`
          id,
          title,
          created_at,
          units!inner(
            id,
            name,
            course_id
          ),
          users!inner(
            id,
            full_name
          )
        `)
        .order('created_at', { ascending: false })
        .limit(limit);

      if (!announcementsError && announcements) {
        announcements.forEach((announcement: any) => {
          activities.push({
            id: announcement.id,
            title: `New announcement: ${announcement.title}`,
            time: this.formatTimeAgo(announcement.created_at),
            type: 'announcement',
            metadata: {
              courseId: announcement.units?.course_id,
              courseName: announcement.units?.name,
              authorName: announcement.users?.full_name,
              authorId: announcement.users?.id
            }
          });
        });
      }

      // Get recent file uploads
      const { data: files, error: filesError } = await supabase
        .from('files')
        .select(`
          id,
          title,
          created_at,
          units!inner(
            id,
            name,
            course_id
          ),
          users!inner(
            id,
            full_name
          )
        `)
        .order('created_at', { ascending: false })
        .limit(limit);

      if (!filesError && files) {
        files.forEach((file: any) => {
          activities.push({
            id: file.id,
            title: `New resource: ${file.title}`,
            time: this.formatTimeAgo(file.created_at),
            type: 'resource_uploaded',
            metadata: {
              resourceId: file.id,
              resourceName: file.title,
              courseId: file.units?.course_id,
              courseName: file.units?.name,
              authorName: file.users?.full_name,
              authorId: file.users?.id
            }
          });
        });
      }

      // Get recent study groups
      const { data: groups, error: groupsError } = await supabase
        .from('channels')
        .select(`
          id,
          name,
          created_at,
          created_by
        `)
        .eq('type', 'study_group')
        .order('created_at', { ascending: false })
        .limit(limit);

      if (!groupsError && groups) {
        groups.forEach(group => {
          activities.push({
            id: group.id,
            title: `New study group: ${group.name}`,
            time: this.formatTimeAgo(group.created_at),
            type: 'study_group_created',
            metadata: {
              groupId: group.id,
              groupName: group.name,
              authorId: group.created_by
            }
          });
        });
      }

      // Sort all activities by time and return the most recent
      return activities
        .sort((a, b) => this.getTimeValue(b.time) - this.getTimeValue(a.time))
        .slice(0, limit);
    } catch (error) {
      console.error('[ExploreService] Error fetching recent activities:', error);
      throw error;
    }
  }

  /**
   * Get explore categories with counts
   */
  static async getExploreCategories(): Promise<ExploreCategory[]> {
    try {
      const categories: ExploreCategory[] = [];

      // Courses category
      const { count: coursesCount, error: coursesError } = await supabase
        .from('courses')
        .select('*', { count: 'exact', head: true });

      if (!coursesError && coursesCount) {
        categories.push({
          id: 'courses',
          title: 'Courses',
          description: 'Browse available courses',
          icon: 'book.fill',
          count: coursesCount,
          route: '/explore/courses'
        });
      }

      // Study Groups category
      const { count: groupsCount, error: groupsError } = await supabase
        .from('channels')
        .select('*', { count: 'exact', head: true })
        .eq('type', 'study_group');

      if (!groupsError && groupsCount) {
        categories.push({
          id: 'study-groups',
          title: 'Study Groups',
          description: 'Join study communities',
          icon: 'person.2.fill',
          count: groupsCount,
          route: '/explore/study-groups'
        });
      }

      // Resources category
      const { count: resourcesCount, error: resourcesError } = await supabase
        .from('files')
        .select('*', { count: 'exact', head: true });

      if (!resourcesError && resourcesCount) {
        categories.push({
          id: 'resources',
          title: 'Resources',
          description: 'Access learning materials',
          icon: 'doc.text.fill',
          count: resourcesCount,
          route: '/explore/resources'
        });
      }

      return categories;
    } catch (error) {
      console.error('[ExploreService] Error fetching explore categories:', error);
      throw error;
    }
  }

  /**
   * Get all explore data in one call
   */
  static async getExploreData(): Promise<ExploreData> {
    try {
      const [stats, activities, categories] = await Promise.all([
        this.getPlatformStats(),
        this.getRecentActivities(),
        this.getExploreCategories()
      ]);

      return {
        stats,
        recentActivities: activities,
        categories
      };
    } catch (error) {
      console.error('[ExploreService] Error fetching explore data:', error);
      throw error;
    }
  }

  /**
   * Format time ago string
   */
  private static formatTimeAgo(dateString: string): string {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffDays = Math.floor(diffHours / 24);

    if (diffHours < 1) {
      return 'Just now';
    } else if (diffHours < 24) {
      return `${diffHours}h ago`;
    } else if (diffDays === 1) {
      return '1d ago';
    } else {
      return `${diffDays}d ago`;
    }
  }

  /**
   * Convert time string to numeric value for sorting
   */
  private static getTimeValue(timeString: string): number {
    if (timeString === 'Just now') return 0;
    
    const match = timeString.match(/(\d+)([hd])/);
    if (!match) return 999;
    
    const value = parseInt(match[1]);
    const unit = match[2];
    
    return unit === 'h' ? value : value * 24;
  }

  /**
   * Get available courses for exploration
   */
  static async getAvailableCourses(limit: number = 20): Promise<any[]> {
    try {
      const { data: courses, error } = await supabase
        .from('courses')
        .select(`
          id,
          name,
          code,
          faculty,
          department,
          description,
          academic_periods!inner(
            id,
            name,
            start_date,
            end_date
          )
        `)
        .order('created_at', { ascending: false })
        .limit(limit);

      if (error) throw error;
      return courses || [];
    } catch (error) {
      console.error('[ExploreService] Error fetching available courses:', error);
      throw error;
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
          units!inner(
            id,
            name,
            code
          )
        `)
        .eq('type', 'study_group')
        .order('created_at', { ascending: false })
        .limit(limit);

      if (error) throw error;
      return groups || [];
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
          units!inner(
            id,
            name,
            code
          ),
          users!inner(
            id,
            full_name
          )
        `)
        .eq('ownership_scope', 'community')
        .order('created_at', { ascending: false })
        .limit(limit);

      if (error) throw error;
      return resources || [];
    } catch (error) {
      console.error('[ExploreService] Error fetching available resources:', error);
      throw error;
    }
  }
}
