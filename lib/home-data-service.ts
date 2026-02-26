// Home Screen Data Service
// Fetches real-time data for the home screen from Supabase

import { supabase, SupabaseHelper } from './supabase-client'

export interface HomeStats {
  activeUnits: number
  totalMaterials: number
  dueSoon: number
}

export interface ActivityItem {
  id: string
  title: string
  time: string
  type: 'announcement' | 'file' | 'discussion' | 'assignment'
  unitId?: string
  unitName?: string
  author?: string
  priority?: 'low' | 'normal' | 'high' | 'urgent'
}

export interface HomeData {
  stats: HomeStats
  activities: ActivityItem[]
  enrolledUnits: Array<{
    id: string
    name: string
    code: string
    semester: string
    isCurrent: boolean
  }>
}

export class HomeDataService {
  /**
   * Get comprehensive home screen data
   */
  static async getHomeData(): Promise<HomeData> {
    try {
      const user = await SupabaseHelper.getCurrentUser()
      if (!user) {
        // Return mock data for unauthenticated users
        return {
          stats: {
            activeUnits: 0,
            totalMaterials: 0,
            dueSoon: 0
          },
          activities: [],
          enrolledUnits: []
        };
      }

      // Fetch all data in parallel
      const [stats, activities, enrolledUnits] = await Promise.all([
        this.getHomeStats(user.id),
        this.getRecentActivities(user.id),
        this.getEnrolledUnits(user.id)
      ])

      return {
        stats,
        activities,
        enrolledUnits
      }
    } catch (error) {
      console.error('Get home data error:', error)
      throw error
    }
  }

  /**
   * Get home screen statistics
   */
  static async getHomeStats(userId: string): Promise<HomeStats> {
    try {
      // Get user's enrolled units
      const { data: enrollments } = await supabase
        .from('unit_enrollments')
        .select(`
          unit_id,
          units!inner (
            id,
            semester (
              id,
              is_current
            )
          )
        `)
        .eq('user_id', userId)

      // Count active units (current semester)
      const activeUnits = enrollments?.filter(
        (enrollment: any) => enrollment.units?.semester?.is_current
      ).length || 0

      // Get total materials count for enrolled units
      const unitIds = enrollments?.map((e: any) => e.unit_id) || []
      let totalMaterials = 0

      if (unitIds.length > 0) {
        const { count } = await supabase
          .from('files')
          .select('*', { count: 'exact', head: true })
          .in('unit_id', unitIds)

        totalMaterials = count || 0
      }

      // Get items due soon (assignments and exams from recent files)
      let dueSoon = 0
      if (unitIds.length > 0) {
        const { count } = await supabase
          .from('files')
          .select('*', { count: 'exact', head: true })
          .in('unit_id', unitIds)
          .in('category', ['ASSIGNMENT', 'EXAM'])
          .gte('created_at', new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString()) // Last 7 days

        dueSoon = count || 0
      }

      return {
        activeUnits,
        totalMaterials,
        dueSoon
      }
    } catch (error) {
      console.error('Get home stats error:', error)
      return {
        activeUnits: 0,
        totalMaterials: 0,
        dueSoon: 0
      }
    }
  }

  /**
   * Get recent activities for the user
   */
  static async getRecentActivities(userId: string, limit: number = 10): Promise<ActivityItem[]> {
    try {
      const unitIds = await this.getUserUnitIds(userId)
      
      if (unitIds.length === 0) return []

      // Get recent announcements
      const { data: announcements } = await supabase
        .from('announcements')
        .select(`
          id,
          title,
          content,
          priority,
          created_at,
          unit_id,
          units (
            name,
            code
          ),
          author:users (
            full_name
          )
        `)
        .in('unit_id', unitIds)
        .order('created_at', { ascending: false })
        .limit(5)

      // Get recent files
      const { data: files } = await supabase
        .from('files')
        .select(`
          id,
          title,
          category,
          created_at,
          unit_id,
          units (
            name,
            code
          ),
          uploader:users (
            full_name
          )
        `)
        .in('unit_id', unitIds)
        .order('created_at', { ascending: false })
        .limit(5)

      // Get recent discussions
      const { data: discussions } = await supabase
        .from('discussions')
        .select(`
          id,
          title,
          created_at,
          unit_id,
          units (
            name,
            code
          ),
          author:users (
            full_name
          )
        `)
        .in('unit_id', unitIds)
        .order('created_at', { ascending: false })
        .limit(5)

      // Transform and combine activities
      const activities: ActivityItem[] = []

      // Add announcements
      announcements?.forEach((announcement: any) => {
        activities.push({
          id: announcement.id,
          title: announcement.title,
          time: this.formatRelativeTime(announcement.created_at),
          type: 'announcement',
          unitId: announcement.unit_id,
          unitName: announcement.units?.name,
          author: announcement.author?.full_name,
          priority: announcement.priority?.toLowerCase() as any
        })
      })

      // Add files
      files?.forEach((file: any) => {
        activities.push({
          id: file.id,
          title: `New ${file.category?.toLowerCase()} uploaded: ${file.title}`,
          time: this.formatRelativeTime(file.created_at),
          type: file.category === 'ASSIGNMENT' ? 'assignment' : 'file',
          unitId: file.unit_id,
          unitName: file.units?.name,
          author: file.uploader?.full_name
        })
      })

      // Add discussions
      discussions?.forEach((discussion: any) => {
        activities.push({
          id: discussion.id,
          title: `New discussion: ${discussion.title}`,
          time: this.formatRelativeTime(discussion.created_at),
          type: 'discussion',
          unitId: discussion.unit_id,
          unitName: discussion.units?.name,
          author: discussion.author?.full_name
        })
      })

      // Sort by time and limit
      return activities
        .sort((a, b) => this.getTimeValue(b.time) - this.getTimeValue(a.time))
        .slice(0, limit)
    } catch (error) {
      console.error('Get recent activities error:', error)
      return []
    }
  }

  /**
   * Get user's enrolled units
   */
  static async getEnrolledUnits(userId: string) {
    try {
      const { data } = await supabase
        .from('unit_enrollments')
        .select(`
          unit_id,
          role,
          units (
            id,
            name,
            code,
            semester (
              id,
              name,
              is_current,
              is_archived
            )
          )
        `)
        .eq('user_id', userId)

      return data?.map((enrollment: any) => ({
        id: enrollment.units.id,
        name: enrollment.units.name,
        code: enrollment.units.code,
        semester: enrollment.units.semester.name,
        isCurrent: enrollment.units.semester.is_current
      })) || []
    } catch (error) {
      console.error('Get enrolled units error:', error)
      return []
    }
  }

  /**
   * Get user's unit IDs for queries
   */
  private static async getUserUnitIds(userId: string): Promise<string[]> {
    try {
      const { data } = await supabase
        .from('unit_enrollments')
        .select('unit_id')
        .eq('user_id', userId)

      return data?.map((e: any) => e.unit_id) || []
    } catch (error) {
      console.error('Get user unit IDs error:', error)
      return []
    }
  }

  /**
   * Format relative time (e.g., "2h ago", "1d ago")
   */
  private static formatRelativeTime(dateString: string): string {
    const date = new Date(dateString)
    const now = new Date()
    const diffMs = now.getTime() - date.getTime()
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60))
    const diffDays = Math.floor(diffHours / 24)

    if (diffDays > 0) {
      return `${diffDays}d ago`
    } else if (diffHours > 0) {
      return `${diffHours}h ago`
    } else {
      const diffMinutes = Math.floor(diffMs / (1000 * 60))
      return `${diffMinutes}m ago`
    }
  }

  /**
   * Convert time string to numeric value for sorting
   */
  private static getTimeValue(timeString: string): number {
    const match = timeString.match(/(\d+)([hd]) ago/)
    if (!match) return 0
    
    const value = parseInt(match[1])
    const unit = match[2]
    
    return unit === 'd' ? value * 24 : value
  }

  /**
   * Subscribe to real-time updates for home screen
   */
  static subscribeToHomeUpdates(userId: string, callback: (data: Partial<HomeData>) => void): (() => void) {
    let unsubscribeFunctions: (() => void)[] = []

    // Get user's units first
    this.getUserUnitIds(userId).then(unitIds => {
      if (unitIds.length === 0) return

      // Subscribe to announcements
      const announcementChannel = supabase
        .channel('home-announcements')
        .on('postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'announcements',
            filter: `unit_id=in.(${unitIds.join(',')})`
          },
          async () => {
            const activities = await this.getRecentActivities(userId)
            callback({ activities })
          }
        )

      // Subscribe to files
      const fileChannel = supabase
        .channel('home-files')
        .on('postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'files',
            filter: `unit_id=in.(${unitIds.join(',')})`
          },
          async () => {
            const [stats, activities] = await Promise.all([
              this.getHomeStats(userId),
              this.getRecentActivities(userId)
            ])
            callback({ stats, activities })
          }
        )

      // Subscribe to discussions
      const discussionChannel = supabase
        .channel('home-discussions')
        .on('postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'discussions',
            filter: `unit_id=in.(${unitIds.join(',')})`
          },
          async () => {
            const activities = await this.getRecentActivities(userId)
            callback({ activities })
          }
        )

      // Subscribe to enrollments
      const enrollmentChannel = supabase
        .channel('home-enrollments')
        .on('postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'unit_enrollments',
            filter: `user_id=eq.${userId}`
          },
          async () => {
            const data = await this.getHomeData()
            callback(data)
          }
        )

      // Subscribe all channels
      announcementChannel.subscribe()
      fileChannel.subscribe()
      discussionChannel.subscribe()
      enrollmentChannel.subscribe()

      // Collect unsubscribe functions
      unsubscribeFunctions = [
        () => announcementChannel.unsubscribe(),
        () => fileChannel.unsubscribe(),
        () => discussionChannel.unsubscribe(),
        () => enrollmentChannel.unsubscribe()
      ]
    })

    // Return unsubscribe function
    return () => {
      unsubscribeFunctions.forEach(unsubscribe => unsubscribe())
    }
  }
}

export default HomeDataService
