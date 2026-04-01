// Home Screen Data Service
// Fetches real-time data for the home screen from Supabase

import { supabase, SupabaseHelper } from "./supabase-client";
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
}

export class HomeDataService {
  /**
   * Get comprehensive home screen data
   */
  static async getHomeData(): Promise<HomeData> {
    try {
      const user = await SupabaseHelper.getCurrentUser();
      if (!user) {
        // Return mock data for unauthenticated users
        return {
          stats: {
            activeUnits: 0,
            totalMaterials: 0,
            dueSoon: 0,
          },
          activities: [],
          enrolledUnits: [],
        };
      }

      // Fetch all data in parallel
      const [stats, activities, enrolledUnits] = await Promise.all([
        this.getHomeStats(user.id),
        this.getRecentActivities(user.id),
        this.getEnrolledUnits(user.id),
      ]);

      return {
        stats,
        activities,
        enrolledUnits,
      };
    } catch (error) {
      console.error("Get home data error:", error);
      throw error;
    }
  }

  /**
   * Get home screen statistics
   */
  static async getHomeStats(userId: string): Promise<HomeStats> {
    try {
      // Get user's enrolled course
      const { data: enrollment } = await supabase
        .from("enrollments")
        .select("course_id")
        .eq("user_id", userId)
        .eq("is_active", true)
        .maybeSingle();

      if (!enrollment) return { activeUnits: 0, totalMaterials: 0, dueSoon: 0 };

      // Get current active period for the course
      const { data: currentPeriod } = await supabase
        .from("academic_periods")
        .select("id")
        .eq("course_id", enrollment.course_id)
        .eq("is_active", true)
        .order("sequence", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!currentPeriod)
        return { activeUnits: 0, totalMaterials: 0, dueSoon: 0 };

      // Count units in current period
      const { count: unitCount } = await supabase
        .from("units")
        .select("*", { count: "exact", head: true })
        .eq("period_id", currentPeriod.id);

      const activeUnits = unitCount || 0;

      // Count files in units of current period
      const { data: unitIds } = await supabase
        .from("units")
        .select("id")
        .eq("period_id", currentPeriod.id);

      let totalMaterials = 0;
      if (unitIds && unitIds.length > 0) {
        const ids = unitIds.map((u: any) => u.id);
        const { count } = await supabase
          .from("files")
          .select("*", { count: "exact", head: true })
          .in("unit_id", ids);

        totalMaterials = count || 0;
      }

      return {
        activeUnits,
        totalMaterials,
        dueSoon: 0,
      };
    } catch (error) {
      console.error("Get home stats error:", error);
      return {
        activeUnits: 0,
        totalMaterials: 0,
        dueSoon: 0,
      };
    }
  }

  /**
   * Get recent activities for the user
   */
  static async getRecentActivities(
    userId: string,
    limit: number = 10,
  ): Promise<ActivityItem[]> {
    try {
      // Get recent announcements for the course — active enrollment only
      const { data: enrollment } = await supabase
        .from("enrollments")
        .select("course_id")
        .eq("user_id", userId)
        .eq("is_active", true)
        .maybeSingle();

      if (!enrollment) return [];

      const { data: announcements } = await supabase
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
        `,
        )
        .eq("course_id", enrollment.course_id)
        .order("created_at", { ascending: false })
        .limit(limit);

      // Transform and combine activities
      const activities: ActivityItem[] = [];

      announcements?.forEach((announcement: any) => {
        activities.push({
          id: announcement.id,
          title: announcement.title,
          time: this.formatRelativeTime(announcement.created_at),
          type: "announcement",
          unitId: announcement.unit_id,
          unitName: announcement.units?.name,
          author: "Class Rep",
          priority: announcement.priority > 0 ? "high" : "normal",
        });
      });

      // Sort by time
      return activities.sort(
        (a, b) => this.getTimeValue(b.time) - this.getTimeValue(a.time),
      );
    } catch (error) {
      console.error("Get recent activities error:", error);
      return [];
    }
  }

  /**
   * Get user's enrolled units
   */
  static async getEnrolledUnits(userId: string) {
    try {
      // Get all visible units for the user
      const allVisibleUnits = await getVisibleUnits(userId);

      return allVisibleUnits.map((unit: any) => ({
        id: unit.id,
        name: unit.name,
        code: unit.code,
        semester: unit.academic_periods?.name || "Current Semester",
        isCurrent: unit.academic_periods?.is_active || false,
      }));
    } catch (error) {
      console.error("Get enrolled units error:", error);
      return [];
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
   */
  static subscribeToHomeUpdates(
    userId: string,
    callback: (data: Partial<HomeData>) => void,
  ): () => void {
    let unsubscribeFunctions: (() => void)[] = [];

    // Get user's visible units first
    getVisibleUnits(userId).then((visibleUnits) => {
      const unitIds = visibleUnits.map((unit: any) => unit.id);
      if (unitIds.length === 0) return;

      // Subscribe to announcements
      const announcementChannel = supabase.channel("home-announcements").on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "announcements",
          filter: `unit_id=in.(${unitIds.join(",")})`,
        },
        async () => {
          const activities = await this.getRecentActivities(userId);
          callback({ activities });
        },
      );

      // Subscribe to files
      const fileChannel = supabase.channel("home-files").on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "files",
          filter: `unit_id=in.(${unitIds.join(",")})`,
        },
        async () => {
          const [stats, activities] = await Promise.all([
            this.getHomeStats(userId),
            this.getRecentActivities(userId),
          ]);
          callback({ stats, activities });
        },
      );

      // Subscribe to discussions
      const discussionChannel = supabase.channel("home-discussions").on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "discussions",
          filter: `unit_id=in.(${unitIds.join(",")})`,
        },
        async () => {
          const activities = await this.getRecentActivities(userId);
          callback({ activities });
        },
      );

      // Subscribe to enrollments
      const enrollmentChannel = supabase.channel("home-enrollments").on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "unit_enrollments",
          filter: `user_id=eq.${userId}`,
        },
        async () => {
          const data = await this.getHomeData();
          callback(data);
        },
      );

      // Subscribe all channels
      announcementChannel.subscribe();
      fileChannel.subscribe();
      discussionChannel.subscribe();
      enrollmentChannel.subscribe();

      // Collect unsubscribe functions
      unsubscribeFunctions = [
        () => announcementChannel.unsubscribe(),
        () => fileChannel.unsubscribe(),
        () => discussionChannel.unsubscribe(),
        () => enrollmentChannel.unsubscribe(),
      ];
    });

    // Return unsubscribe function
    return () => {
      unsubscribeFunctions.forEach((unsubscribe) => unsubscribe());
    };
  }
}

export default HomeDataService;
