import { createClient } from '@supabase/supabase-js';
import { sendAnnouncementNotification } from './notification-service';
import { supabase } from './supabase-client';
import { getVisibleAnnouncements } from './visibility.utils';

// Re-export for backward compatibility
export { getVisibleAnnouncements };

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
    imageUrl?: string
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
    imageUrl?: string
}

export class ChannelService {
    /**
     * Check if user is a class rep for a course
     */
    static async isClassRep(userId: string, classId: string): Promise<boolean> {
        try {
            const { data, error } = await supabase
                .from('class_enrollments')
                .select('role')
                .eq('user_id', userId)
                .eq('class_id', classId)
                .maybeSingle()

            if (error) throw error
            return data?.role === 'class_rep'
        } catch (error) {
            console.error('Error checking class rep status:', error)
            return false
        }
    }

    /**
     * Get announcements for a course or unit (with visibility filtering)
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

            if (filters.unitId) {
                console.log('[ChannelService] Filtering by unit_id:', filters.unitId);
                query = query.eq('unit_id', filters.unitId)
            } else if (filters.courseId) {
                console.log('[ChannelService] Filtering by course_id:', filters.courseId);
                query = query.eq('course_id', filters.courseId)
            }
            if (filters.channelId) query = query.eq('channel_id', filters.channelId)

            console.log('[ChannelService] Executing query for announcements...');
            const { data, error } = await query
            console.log('[ChannelService] Query result:', { data: data?.length || 0, error: error?.message });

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
                imageUrl: item.image_url,
                createdAt: item.created_at,
                updatedAt: item.updated_at
            }))
        } catch (error) {
            console.error('Error fetching announcements:', error)
            return []
        }
    }

    /**
     * Get visibility-filtered announcements for current user
     */
    static async getVisibleAnnouncementsForUser(userId: string): Promise<Announcement[]> {
        try {
            const announcements = await getVisibleAnnouncements(userId)
            
            return announcements.map((item: any) => ({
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
                imageUrl: item.image_url,
                createdAt: item.created_at,
                updatedAt: item.updated_at
            }))
        } catch (error) {
            console.error('Error fetching visible announcements:', error)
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

            console.log('[ChannelService] Creating announcement with user:', user.id)
            console.log('[ChannelService] Announcement data:', announcement)

            // Use service role client for admin operations to bypass RLS
            const serviceRoleClient = createClient(
                process.env.EXPO_PUBLIC_SUPABASE_URL!,
                process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY!
            )

            const { data, error } = await serviceRoleClient
                .from('announcements')
                .insert({
                    title: announcement.title,
                    content: announcement.content,
                    course_id: null, // Set to null like vault tab to avoid foreign key constraint
                    unit_id: announcement.unitId,
                    period_id: announcement.periodId,
                    channel_id: announcement.channelId,
                    author_id: user.id,
                    priority: announcement.priority || 0,
                    is_pinned: announcement.isPinned || false,
                    image_url: announcement.imageUrl
                })
                .select()
                .single()

            if (error) {
                console.error('[ChannelService] Error creating announcement:', error)
                throw error
            }

            console.log('[ChannelService] Successfully created announcement:', data.id)

            // Send notification to relevant users
            if (announcement.unitId) {
                try {
                    await sendAnnouncementNotification(
                        announcement.courseId || 'unknown',
                        announcement.unitId,
                        announcement.title,
                        user.user_metadata?.full_name || 'Class Representative',
                        announcement.periodId
                    );
                    console.log('[ChannelService] Announcement notification sent successfully');
                } catch (notifError) {
                    console.error('[ChannelService] Error sending announcement notification:', notifError);
                    // Don't throw error - notification failure shouldn't break announcement creation
                }
            }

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
                imageUrl: data.image_url,
                createdAt: data.created_at,
                updatedAt: data.updated_at
            }
        } catch (error) {
            console.error('Error creating announcement:', error)
            return null
        }
    }

    /**
     * Update an announcement
     */
    static async updateAnnouncement(id: string, updates: Partial<CreateAnnouncementDTO>): Promise<boolean> {
        try {
            // Use service role client for admin operations
            const serviceRoleClient = createClient(
                process.env.EXPO_PUBLIC_SUPABASE_URL!,
                process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY!
            )

            const { error } = await serviceRoleClient
                .from('announcements')
                .update({
                    title: updates.title,
                    content: updates.content,
                    priority: updates.priority,
                    is_pinned: updates.isPinned,
                    image_url: updates.imageUrl,
                    updated_at: new Date().toISOString()
                })
                .eq('id', id)

            if (error) throw error
            return true
        } catch (error) {
            console.error('Error updating announcement:', error)
            return false
        }
    }

    /**
     * Delete an announcement
     */
    static async deleteAnnouncement(id: string): Promise<boolean> {
        try {
            // Use service role client for admin operations
            const serviceRoleClient = createClient(
                process.env.EXPO_PUBLIC_SUPABASE_URL!,
                process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY!
            )

            const { error } = await serviceRoleClient
                .from('announcements')
                .delete()
                .eq('id', id)

            if (error) throw error
            return true
        } catch (error) {
            console.error('Error deleting announcement:', error)
            return false
        }
    }

    /**
     * Get academic info with units for a user
     */
    static async getAcademicInfo(userId: string): Promise<any> {
        try {
            // Get student academic info
            const { data: academicData, error: academicError } = await supabase
                .from('student_academic_info')
                .select(`
                    course_id,
                    course_name,
                    current_year,
                    joining_year,
                    current_period_id,
                    group_name
                `)
                .eq('user_id', userId)
                .eq('is_archived', false)
                .maybeSingle()

            if (academicError) throw academicError
            if (!academicData) return null

            // Get units for this user's course
            const { data: units, error: unitsError } = await supabase
                .from('units')
                .select('id, name, code, class_id, course_id, period_id')
                .or(`class_id.eq.${academicData.course_id},course_id.eq.${academicData.course_id}`)
                .order('code')

            if (unitsError) throw unitsError

            // Get current period name if available
            let currentPeriod = null
            if (academicData.current_period_id) {
                const { data: periodData } = await supabase
                    .from('academic_periods')
                    .select('name')
                    .eq('id', academicData.current_period_id)
                    .maybeSingle()
                
                currentPeriod = periodData?.name || 'Current Period'
            }

            return {
                course: {
                    id: academicData.course_id,
                    name: academicData.course_name,
                    duration: 4 // Default duration
                },
                currentYear: academicData.current_year,
                joiningYear: academicData.joining_year,
                currentPeriodId: academicData.current_period_id,
                currentPeriod: currentPeriod,
                selectedGroup: academicData.group_name,
                units: units || []
            }
        } catch (error) {
            console.error('Error fetching academic info:', error)
            return null
        }
    }
}
