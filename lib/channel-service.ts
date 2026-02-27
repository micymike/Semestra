import { supabase } from './supabase-client'

export interface Announcement {
    id: string
    title: string
    content: string
    courseId: string
    unitId?: string
    periodId?: string
    channelId?: string
    authorId: string
    authorName?: string
    priority: number
    isPinned: boolean
    createdAt: string
    updatedAt: string
}

export interface CreateAnnouncementDTO {
    title: string
    content: string
    courseId: string
    unitId?: string
    periodId?: string
    channelId?: string
    priority?: number
    isPinned?: boolean
}

export class ChannelService {
    /**
     * Check if user is a class rep for a course
     */
    static async isClassRep(userId: string, courseId: string): Promise<boolean> {
        try {
            const { data, error } = await supabase
                .from('enrollments')
                .select('role')
                .eq('user_id', userId)
                .eq('course_id', courseId)
                .maybeSingle()

            if (error) throw error
            return data?.role === 'class_rep'
        } catch (error) {
            console.error('Error checking class rep status:', error)
            return false
        }
    }

    /**
     * Get announcements for a course or unit
     */
    static async getAnnouncements(filters: {
        courseId?: string
        unitId?: string
        channelId?: string
    }): Promise<Announcement[]> {
        try {
            let query = supabase
                .from('announcements')
                .select(`
          *,
          author:users(id, full_name)
        `)
                .order('is_pinned', { ascending: false })
                .order('created_at', { ascending: false })

            if (filters.courseId) query = query.eq('course_id', filters.courseId)
            if (filters.unitId) query = query.eq('unit_id', filters.unitId)
            if (filters.channelId) query = query.eq('channel_id', filters.channelId)

            const { data, error } = await query

            if (error) throw error

            return data.map((item: any) => ({
                id: item.id,
                title: item.title,
                content: item.content,
                courseId: item.course_id,
                unitId: item.unit_id,
                periodId: item.period_id,
                channelId: item.channel_id,
                authorId: item.author_id,
                authorName: item.author?.full_name || 'Anonymous',
                priority: item.priority,
                isPinned: item.is_pinned,
                createdAt: item.created_at,
                updatedAt: item.updated_at
            }))
        } catch (error) {
            console.error('Error fetching announcements:', error)
            return []
        }
    }

    /**
     * Create a new announcement
     */
    static async createAnnouncement(announcement: CreateAnnouncementDTO): Promise<Announcement | null> {
        try {
            const { data: { user } } = await supabase.auth.getUser()
            if (!user) throw new Error('User not authenticated')

            const { data, error } = await supabase
                .from('announcements')
                .insert({
                    title: announcement.title,
                    content: announcement.content,
                    course_id: announcement.courseId,
                    unit_id: announcement.unitId,
                    period_id: announcement.periodId,
                    channel_id: announcement.channelId,
                    author_id: user.id,
                    priority: announcement.priority || 0,
                    is_pinned: announcement.isPinned || false
                })
                .select()
                .single()

            if (error) throw error

            return {
                id: data.id,
                title: data.title,
                content: data.content,
                courseId: data.course_id,
                unitId: data.unit_id,
                periodId: data.period_id,
                channelId: data.channel_id,
                authorId: data.author_id,
                authorName: user.user_metadata?.full_name || 'Me',
                priority: data.priority,
                isPinned: data.is_pinned,
                createdAt: data.created_at,
                updatedAt: data.updated_at
            }
        } catch (error) {
            console.error('Error creating announcement:', error)
            return null
        }
    }
}
