// Home Screen Data Service
// Fetches real-time data for the home screen from Supabase
// Uses cache-first strategy to prevent race conditions on app startup

import { DataCache } from "./data-cache";
import { ArchiveModeService } from "./archive-mode-service";
import { supabase, SupabaseHelper } from "./supabase-client";
//import { getVisibleUnits } from "./visibility.utils";
import { getVisibleUnits } from "./visibility.utils";

export interface HomeStats {
  activeUnits: number;
  totalMaterials: number;
  dueSoon: number;
}

export interface ActivityItem {
  id: string;
  title: string;
  time: string;
  type: "announcement" | "file" | "discussion" | "assignment";
  unitId?: string;
  unitName?: string;
  author?: string;
  priority?: "low" | "normal" | "high" | "urgent";
}

export interface HomeData {
  stats: HomeStats;
  activities: ActivityItem[];
  enrolledUnits: Array<{
    id: string;
    name: string;
    code: string;
    semester: string;
    isCurrent: boolean;
  }>;
  course?: {
    id: string;
    name: string;
    faculty: string;
    department: string;
  } | null;
}

export class HomeDataService {
  /**
   * Clear all home data caches for a user
   * Useful for debugging and forcing fresh data
   */
  static async clearUserCache(userId: string): Promise<void> {
    try {
      await Promise.all([
        DataCache.setCachedData("@cache_home_data", null),
        DataCache.setCachedData(`@cache_home_stats_${userId}`, null),
        DataCache.setCachedData(`@cache_activities_v2_${userId}`, null),
        DataCache.setCachedData(`@cache_enrolled_units_${userId}`, null),
      ]);
    } catch (error) {
      console.error('[HomeData] Error clearing cache:', error);
    }
  }

  /**
   * Get comprehensive home screen data
   * Uses cache-first strategy: return cached data immediately, sync fresh data in background
   */
  static async getHomeData(useCache = true): Promise<HomeData> {
    try {
      const user = await SupabaseHelper.getCurrentUser();
      if (!user) {
        return {
          stats: { activeUnits: 0, totalMaterials: 0, dueSoon: 0 },
          activities: [],
          enrolledUnits: [],
        };
      }

      // Try to load from cache first
      if (useCache) {
        const cached = await DataCache.getCachedData("@cache_home_data");
        if (cached) {
          // Sync fresh data in background without blocking
          this.getHomeDataFresh(user.id).catch(e => 
            console.warn("[HomeData] Background sync failed:", e?.message)
          );
          return cached as HomeData;
        }
      }

      // No cache, fetch fresh
      return await this.getHomeDataFresh(user.id);
    } catch (error) {
      console.error("Get home data error:", error);
      // Return cached data as fallback
      const cached = await DataCache.getCachedData("@cache_home_data");
      if (cached) return cached as HomeData;
      throw error;
    }
  }

  /**
   * Fetch fresh home data and cache it
   */
  private static async getHomeDataFresh(userId: string): Promise<HomeData> {
    const [stats, activities, enrolledUnits] = await Promise.all([
      this.getHomeStats(userId, false),
      this.getRecentActivities(userId, 10, false),
      this.getEnrolledUnits(userId, false),
    ]);

    const data = { stats, activities, enrolledUnits };
    await DataCache.setCachedData("@cache_home_data", data);
    return data;
  }

  /**
   * Get home screen statistics
   * Cached to prevent duplicate queries
   */
  static async getHomeStats(userId: string, useCache = true): Promise<HomeStats> {
    try {
      // Check cache first
      const cacheKey = `@cache_home_stats_${userId}`;
      const cached = useCache ? await DataCache.getCachedData(cacheKey) : null;
      if (cached) {
        return cached as HomeStats;
      }

      // Check if user is class rep
      const { data: userData } = await supabase
        .from("users")
        .select("role")
        .eq("id", userId)
        .maybeSingle();

      const isClassRep = userData?.role === "class_rep" || userData?.role === "super_admin" || (userData as any)?.role === "admin";
      const archiveMode = await ArchiveModeService.get();
      let unitIds: string[] = [];

      if (archiveMode) {
        const { data: archiveUnits } = await supabase
          .from("units")
          .select("id")
          .eq("class_id", archiveMode.classId)
          .eq("period_id", archiveMode.periodId);

        unitIds = archiveUnits?.map((u: any) => u.id) || [];
      } else if (isClassRep) {
        // For class reps, first try to get enrolled class, fallback to created class
        let classId: string | null = null;
        
        // Try class_enrollments first
        const { data: enrollment } = await supabase
          .from("class_enrollments")
          .select("class_id")
          .eq("user_id", userId)
          .eq("is_active", true)
          .maybeSingle();

        console.log('[HomeStats] Class rep enrollment:', enrollment);
        
        if (enrollment?.class_id) {
          classId = enrollment.class_id;
        } else {
          // Fallback: get class they created
          const { data: createdClass } = await supabase
            .from("classes")
            .select("id")
            .eq("created_by", userId)
            .maybeSingle();
          
          console.log('[HomeStats] Class rep created class:', createdClass);
          classId = createdClass?.id || null;
        }
        
        if (classId) {
          // Get all active units in this class
          const { data: units } = await supabase
            .from("units")
            .select("id")
            .eq("class_id", classId)
            .eq("is_active", true);

          console.log('[HomeStats] Found units for class:', classId, units?.length);
          unitIds = units?.map((u: any) => u.id) || [];
        }
      } else {
        // For students, use class_enrollments to get their class, then get all units in that class
        try {
          // Get student's enrolled class
          const { data: enrollment } = await supabase
            .from("class_enrollments")
            .select("class_id")
            .eq("user_id", userId)
            .eq("is_active", true)
            .maybeSingle();

          console.log('[HomeStats] Student class enrollment:', enrollment);
          
          if (enrollment?.class_id) {
            // Get all active units in this class
            const { data: units } = await supabase
              .from("units")
              .select("id")
              .eq("class_id", enrollment.class_id)
              .eq("is_active", true);

            console.log('[HomeStats] Found units for student class:', enrollment.class_id, units?.length);
            unitIds = units?.map((u: any) => u.id) || [];
          } else {
            console.log('[HomeStats] Student not enrolled in any class');
            unitIds = [];
          }
        } catch (error) {
          console.error('[HomeStats] Error getting student class enrollment:', error);
          unitIds = [];
        }
      }

      const activeUnits = unitIds.length;

      let totalMaterials = 0;
      let dueSoon = 0;

      if (unitIds.length > 0) {
        // Count files for enrolled units
        const { count } = await supabase
          .from("files")
          .select("*", { count: "exact", head: true })
          .in("unit_id", unitIds);

        totalMaterials = count || 0;

        // Count due soon assignments (assignments due in next 7 days)
        const { data: assignments } = await supabase
          .from("assignments")
          .select("due_date")
          .in("unit_id", unitIds)
          .gte("due_date", new Date().toISOString())
          .lte("due_date", new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString());

        dueSoon = assignments?.length || 0;
      }

      const stats = {
        activeUnits,
        totalMaterials,
        dueSoon,
      };

      // Cache the result
      await DataCache.setCachedData(cacheKey, stats);
      return stats;
    } catch (error) {
      console.error("Get home stats error:", error);
      // Return cached data as fallback
      const cacheKey = `@cache_home_stats_${userId}`;
      const cached = await DataCache.getCachedData(cacheKey);
      return (cached as HomeStats) || { activeUnits: 0, totalMaterials: 0, dueSoon: 0 };
    }
  }

  /**
   * Get recent activities for the user
   * Cached to prevent duplicate queries
   */
  static async getRecentActivities(
    userId: string,
    limit: number = 10,
    useCache = true,
  ): Promise<ActivityItem[]> {
    try {
      // Check cache first
      const cacheKey = `@cache_activities_v2_${userId}`;
      const cached = useCache ? await DataCache.getCachedData(cacheKey) : null;
      if (cached) {
        return cached as ActivityItem[];
      }

      // Check if user is class rep
      const { data: userData } = await supabase
        .from("users")
        .select("role")
        .eq("id", userId)
        .maybeSingle();

      const isClassRep = userData?.role === "class_rep" || userData?.role === "super_admin" || (userData as any)?.role === "admin";
      const archiveMode = await ArchiveModeService.get();
      let unitIds: string[] = [];

      if (archiveMode) {
        const { data: archiveUnits } = await supabase
          .from("units")
          .select("id")
          .eq("class_id", archiveMode.classId)
          .eq("period_id", archiveMode.periodId);

        unitIds = archiveUnits?.map((u: any) => u.id) || [];
      } else if (isClassRep) {
        // For class reps, first try to get enrolled class, fallback to created class
        let classId: string | null = null;
        
        // Try class_enrollments first
        const { data: enrollment } = await supabase
          .from("class_enrollments")
          .select("class_id")
          .eq("user_id", userId)
          .eq("is_active", true)
          .maybeSingle();
        
        if (enrollment?.class_id) {
          classId = enrollment.class_id;
        } else {
          // Fallback: get class they created
          const { data: createdClass } = await supabase
            .from("classes")
            .select("id")
            .eq("created_by", userId)
            .maybeSingle();
          
          classId = createdClass?.id || null;
        }
        
        if (classId) {
          const { data: units } = await supabase
            .from("units")
            .select("id")
            .eq("class_id", classId)
            .eq("is_active", true);

          unitIds = units?.map((u: any) => u.id) || [];
        }
      } else {
        // For students, use class_enrollments to get their class, then get all units in that class
        try {
          // Get student's enrolled class
          const { data: enrollment } = await supabase
            .from("class_enrollments")
            .select("class_id")
            .eq("user_id", userId)
            .eq("is_active", true)
            .maybeSingle();
          
          if (enrollment?.class_id) {
            // Get all active units in this class
            const { data: units } = await supabase
              .from("units")
              .select("id")
              .eq("class_id", enrollment.class_id)
              .eq("is_active", true);

            unitIds = units?.map((u: any) => u.id) || [];
          } else {
            unitIds = [];
          }
        } catch (error) {
          console.error('[HomeActivities] Error getting student class enrollment:', error);
          unitIds = [];
        }
      }

      if (unitIds.length === 0) return [];

      // Get announcements from these units.
      // NOTE: no users embed — the author FKs point at auth.users, which
      // PostgREST can't embed from the public schema (PGRST200). The UI
      // already falls back to "Class Rep", so skip the join entirely.
      const { data: announcements, error: annError } = await supabase
        .from("announcements")
        .select(
          `
          id,
          title,
          content,
          priority,
          created_at,
          unit_id,
          units (
            name,
            code
          )
        `
        )
        .in("unit_id", unitIds)
        .order("created_at", { ascending: false })
        .limit(limit);
      if (annError) console.error("[HomeActivities] announcements query failed:", annError.message);

      // Get recent file uploads from these units (same: no users embed).
      const { data: files, error: filesError } = await supabase
        .from("files")
        .select(
          `
          id,
          title,
          created_at,
          unit_id,
          file_type,
          units (
            name,
            code
          )
        `
        )
        .in("unit_id", unitIds)
        .order("created_at", { ascending: false })
        .limit(limit);
      if (filesError) console.error("[HomeActivities] files query failed:", filesError.message);

      // Transform and combine activities
      const activities: ActivityItem[] = [];

      // Process announcements
      announcements?.forEach((announcement: any) => {
        activities.push({
          id: announcement.id,
          title: announcement.title,
          time: this.formatRelativeTime(announcement.created_at),
          type: "announcement",
          unitId: announcement.unit_id,
          unitName: announcement.units?.name,
          author: announcement.users?.full_name || "Class Rep",
          priority: announcement.priority > 0 ? "high" : "normal",
        });
      });

      // Process file uploads
      files?.forEach((file: any) => {
        activities.push({
          id: file.id,
          title: `New material: ${file.title}`,
          time: this.formatRelativeTime(file.created_at),
          type: "file",
          unitId: file.unit_id,
          unitName: file.units?.name,
          author: file.users?.full_name || "Unknown",
          priority: "normal",
        });
      });

      // Sort by time
      const sorted = activities.sort(
        (a, b) => this.getTimeValue(b.time) - this.getTimeValue(a.time)
      );

      // Cache the result
      await DataCache.setCachedData(cacheKey, sorted);
      return sorted;
    } catch (error) {
      console.error("Get recent activities error:", error);
      // Return cached data as fallback
      const cacheKey = `@cache_activities_v2_${userId}`;
      const cached = await DataCache.getCachedData(cacheKey);
      return (cached as ActivityItem[]) || [];
    }
  }

  /**
   * Get user's enrolled units
   * Cached to prevent duplicate queries
   */
  static async getEnrolledUnits(userId: string, useCache = true) {
    try {
      // Check cache first
      const cacheKey = `@cache_enrolled_units_${userId}`;
      const cached = useCache ? await DataCache.getCachedData(cacheKey) : null;
      if (cached) {
        return cached as Array<{
          id: string;
          name: string;
          code: string;
          semester: string;
          isCurrent: boolean;
        }>;
      }

      // Check if user is class rep
      const { data: userData } = await supabase
        .from("users")
        .select("role")
        .eq("id", userId)
        .maybeSingle();

      const isClassRep = userData?.role === "class_rep" || userData?.role === "super_admin" || (userData as any)?.role === "admin";
      const archiveMode = await ArchiveModeService.get();
      let allVisibleUnits: any[] = [];

      if (archiveMode) {
        const { data: units } = await supabase
          .from("units")
          .select("id, name, code, period_id")
          .eq("class_id", archiveMode.classId)
          .eq("period_id", archiveMode.periodId);

        allVisibleUnits = units || [];
      } else if (isClassRep) {
        // For class reps, first try to get enrolled class, fallback to created class
        let classId: string | null = null;
        
        // Try class_enrollments first
        const { data: enrollment } = await supabase
          .from("class_enrollments")
          .select("class_id")
          .eq("user_id", userId)
          .eq("is_active", true)
          .maybeSingle();
        
        if (enrollment?.class_id) {
          classId = enrollment.class_id;
        } else {
          // Fallback: get class they created
          const { data: createdClass } = await supabase
            .from("classes")
            .select("id")
            .eq("created_by", userId)
            .maybeSingle();
          
          classId = createdClass?.id || null;
        }
        
        if (classId) {
          const { data: units } = await supabase
            .from("units")
            .select("id, name, code, period_id")
            .eq("class_id", classId)
            .eq("is_active", true);

          allVisibleUnits = units || [];
        }
      } else {
        // For students, use class_enrollments to get their class, then get all units in that class
        try {
          // Get student's enrolled class
          const { data: enrollment } = await supabase
            .from("class_enrollments")
            .select("class_id")
            .eq("user_id", userId)
            .eq("is_active", true)
            .maybeSingle();
          
          if (enrollment?.class_id) {
            // Get all active units in this class
            const { data: units } = await supabase
              .from("units")
              .select("id, name, code, period_id")
              .eq("class_id", enrollment.class_id)
              .eq("is_active", true);

            allVisibleUnits = units || [];
          } else {
            allVisibleUnits = [];
          }
        } catch (error) {
          console.error('[HomeEnrolledUnits] Error getting student class enrollment:', error);
          allVisibleUnits = [];
        }
      }

      const units = allVisibleUnits.map((unit: any) => ({
        id: unit.id,
        name: unit.name,
        code: unit.code,
        semester: unit.academic_periods?.name || "Current Semester",
        isCurrent: unit.academic_periods?.is_active || false,
      }));

      // Cache the result
      await DataCache.setCachedData(cacheKey, units);
      return units;
    } catch (error) {
      console.error("Get enrolled units error:", error);
      // Return cached data as fallback
      const cacheKey = `@cache_enrolled_units_${userId}`;
      const cached = await DataCache.getCachedData(cacheKey);
      return (cached as Array<{
        id: string;
        name: string;
        code: string;
        semester: string;
        isCurrent: boolean;
      }>) || [];
    }
  }

  /**
   * Format relative time (e.g., "2h ago", "1d ago")
   */
  private static formatRelativeTime(dateString: string): string {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffDays = Math.floor(diffHours / 24);

    if (diffDays > 0) {
      return `${diffDays}d ago`;
    } else if (diffHours > 0) {
      return `${diffHours}h ago`;
    } else {
      const diffMinutes = Math.floor(diffMs / (1000 * 60));
      return `${diffMinutes}m ago`;
    }
  }

  /**
   * Convert time string to numeric value for sorting
   */
  private static getTimeValue(timeString: string): number {
    const match = timeString.match(/(\d+)([hd]) ago/);
    if (!match) return 0;

    const value = parseInt(match[1]);
    const unit = match[2];

    return unit === "d" ? value * 24 : value;
  }

  /**
   * Subscribe to real-time updates for home screen
   * Delayed to prevent overwhelming the connection during initial load
   */
  static subscribeToHomeUpdates(
    userId: string,
    callback: (data: Partial<HomeData>) => void
  ): () => void {
    let unsubscribeFunctions: (() => void)[] = [];

    // Delay subscription setup by 2 seconds to avoid race condition
    const subscriptionTimeout = setTimeout(async () => {
      // Get user's role first
      const { data: userData } = await supabase
        .from("users")
        .select("role")
        .eq("id", userId)
        .maybeSingle();

      const isClassRep = userData?.role === "class_rep" || userData?.role === "super_admin" || (userData as any)?.role === "admin";
      let unitIds: string[] = [];

      if (isClassRep) {
        // For class reps, first try to get enrolled class, fallback to created class
        let classId: string | null = null;
        
        // Try class_enrollments first
        const { data: enrollment } = await supabase
          .from("class_enrollments")
          .select("class_id")
          .eq("user_id", userId)
          .eq("is_active", true)
          .maybeSingle();
        
        if (enrollment?.class_id) {
          classId = enrollment.class_id;
        } else {
          // Fallback: get class they created
          const { data: createdClass } = await supabase
            .from("classes")
            .select("id")
            .eq("created_by", userId)
            .maybeSingle();
          
          classId = createdClass?.id || null;
        }
        
        if (classId) {
          const { data: units } = await supabase
            .from("units")
            .select("id")
            .eq("class_id", classId)
            .eq("is_active", true);

          unitIds = units?.map((u: any) => u.id) || [];
        }
      } else {
        // For students, use the visibility utils with fallback
        try {
          const visibleUnits = await getVisibleUnits(userId);
          unitIds = visibleUnits.map((unit: any) => unit.id);
          
          // If no units found via visibility, try direct enrollment check
          if (unitIds.length === 0) {
            const { data: directEnrollments } = await supabase
              .from("unit_enrollments")
              .select("unit_id")
              .eq("user_id", userId);
            
            if (directEnrollments && directEnrollments.length > 0) {
              unitIds = directEnrollments.map((e: any) => e.unit_id);
            }
          }
        } catch (error) {
          // Fallback to direct enrollment
          const { data: directEnrollments } = await supabase
            .from("unit_enrollments")
            .select("unit_id")
            .eq("user_id", userId);
          
          unitIds = directEnrollments?.map((e: any) => e.unit_id) || [];
        }
      }

      if (unitIds.length === 0) return;

        const annChannelName = `home-announcements-${userId}`;
        const fileChannelName = `home-files-${userId}`;
        const enrollChannelName = `home-enrollments-${userId}`;

        supabase.channel(annChannelName).unsubscribe();
        supabase.channel(fileChannelName).unsubscribe();
        supabase.channel(enrollChannelName).unsubscribe();

        // Subscribe to announcements
        const announcementChannel = supabase
          .channel(annChannelName)
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: "announcements",
              filter: `unit_id=in.(${unitIds.join(",")})`,
            },
            async () => {
              // Invalidate cache on change
              await DataCache.setCachedData(
                `@cache_activities_v2_${userId}`,
                null
              );
              const activities = await this.getRecentActivities(userId);
              callback({ activities });
            }
          );

        // Subscribe to files
        const fileChannel = supabase
          .channel(fileChannelName)
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: "files",
              filter: `unit_id=in.(${unitIds.join(",")})`,
            },
            async () => {
              // Invalidate cache on change
              await DataCache.setCachedData(`@cache_home_stats_${userId}`, null);
              const [stats, activities] = await Promise.all([
                this.getHomeStats(userId),
                this.getRecentActivities(userId),
              ]);
              callback({ stats, activities });
            }
          );

        // Subscribe to enrollments
        const enrollmentChannel = supabase
          .channel(enrollChannelName)
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: "unit_enrollments",
              filter: `user_id=eq.${userId}`,
            },
            async () => {
              // Invalidate all caches on enrollment change
              await DataCache.setCachedData(`@cache_home_data`, null);
              const data = await this.getHomeData(false);
              callback(data);
            }
          );

        // Subscribe all channels
        announcementChannel.subscribe();
        fileChannel.subscribe();
        enrollmentChannel.subscribe();

        // Collect unsubscribe functions
        unsubscribeFunctions = [
          () => announcementChannel.unsubscribe(),
          () => fileChannel.unsubscribe(),
          () => enrollmentChannel.unsubscribe(),
        ];
    }, 2000);

    // Return unsubscribe function
    return () => {
      clearTimeout(subscriptionTimeout);
      unsubscribeFunctions.forEach((unsubscribe) => unsubscribe());
    };
  }
}

export default HomeDataService;
