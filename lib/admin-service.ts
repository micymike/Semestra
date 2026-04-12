// Admin Service for Semestra Backend Integration
// Handles all admin operations for announcements, invite codes, and file management

import { supabase, SupabaseHelper } from './supabase-client';

// Types
export interface Announcement {
  id: string;
  period_id: string;
  group_id: string;
  unit_id: string | null;
  author_id: string;
  title: string;
  content: string;
  is_pinned: boolean;
  priority: 'low' | 'normal' | 'high' | 'urgent';
  file_attachments: string[];
  created_at: string;
  updated_at: string;
  // Computed fields
  author_name?: string;
}

export interface AnnouncementAnalytics {
  id: string;
  title: string;
  posted_at: string;
  total_members: number;
  read_count: number;
  unread_count: number;
  read_percentage: number;
}

export interface InviteCode {
  id: string;
  unit_id: string;
  code: string;
  created_by: string;
  max_uses: number;
  uses_count: number;
  expires_at: string;
  is_active: boolean;
  created_at: string;
}

export interface UnitMember {
  id: string;
  email: string;
  full_name: string;
  student_id?: string;
  role: 'student' | 'class_rep' | 'lecturer';
  joined_at: string;
  is_active: boolean;
}

export interface VaultFile {
  id: string;
  unit_id: string;
  uploader_id: string;
  title: string;
  description?: string;
  file_url: string;
  file_type: string;
  file_size?: number;
  tags: string[];
  category: 'notes' | 'assignment' | 'exam' | 'slides' | 'other';
  is_public: boolean;
  download_count: number;
  created_at: string;
  updated_at: string;
  // Computed fields
  uploader_name?: string;
}

export class AdminService {
  /**
   * Check if current user has admin permissions for a unit
   */
  static async canManageUnit(unitId: string): Promise<boolean> {
    try {
      const user = await SupabaseHelper.getCurrentUser();
      if (!user) return false;

      // Check if user is class_rep or lecturer for this unit
      const { data } = await supabase
        .from('unit_enrollments')
        .select('role')
        .eq('user_id', user.id)
        .eq('unit_id', unitId)
        .single();

      return (data as any)?.role === 'class_rep' || (data as any)?.role === 'lecturer';
    } catch (error) {
      console.error('Permission check error:', error);
      return false;
    }
  }

  // ==================== ANNOUNCEMENTS ====================

  /**
   * Get announcements scoped to a course + optional period + optional unit.
   * The announcements table has no group_id column — scope is course_id + period_id.
   */
  static async getGroupAnnouncements(courseId: string, periodId: string | null, unitId: string | null): Promise<Announcement[]> {
    try {
      let query = (supabase as any)
        .from('announcements')
        .select(`
          *,
          users!announcements_author_id_public_fkey(full_name)
        `)
        .eq('course_id', courseId)
        .order('created_at', { ascending: false });

      if (periodId) {
        query = query.eq('period_id', periodId);
      }
      if (unitId !== undefined) {
        query = query.is('unit_id', unitId);
      }

      const { data, error } = await query;
      if (error) throw error;

      return (data || []).map((announcement: any) => ({
        id: announcement.id,
        period_id: announcement.period_id,
        group_id: '',
        unit_id: announcement.unit_id ?? null,
        author_id: announcement.author_id,
        title: announcement.title,
        content: announcement.content,
        is_pinned: announcement.is_pinned,
        priority: announcement.priority,
        file_attachments: announcement.file_attachments || [],
        created_at: announcement.created_at,
        updated_at: announcement.updated_at,
        author_name: announcement.users?.full_name || 'Unknown',
      }));
    } catch (error) {
      console.error('Get announcements error:', error);
      throw error;
    }
  }

  /**
   * Create a new announcement
   */
  static async createAnnouncement(
    periodId: string,
    groupId: string,
    unitId: string | null,
    title: string,
    content: string,
    isPinned: boolean = false,
    priority: 'low' | 'normal' | 'high' | 'urgent' = 'normal',
    fileAttachments: string[] = []
  ): Promise<Announcement> {
    try {
      const user = await SupabaseHelper.getCurrentUser();
      if (!user) throw new Error('User not authenticated');

      const { data, error } = await supabase
        .from('announcements')
        .insert({
          period_id: periodId,
          group_id: groupId,
          unit_id: unitId,
          author_id: user.id,
          title,
          content,
          is_pinned: isPinned,
          priority,
          file_attachments: fileAttachments,
        })
        .select()
        .single();

      if (error) throw error;
      return data as unknown as Announcement;
    } catch (error) {
      console.error('Create announcement error:', error);
      throw error;
    }
  }

  /**
   * Update an existing announcement
   */
  static async updateAnnouncement(
    announcementId: string,
    updates: Partial<{
      title: string;
      content: string;
      is_pinned: boolean;
      priority: 'low' | 'normal' | 'high' | 'urgent';
      file_attachments: string[];
    }>
  ): Promise<Announcement> {
    try {
      const { data, error } = await supabase
        .from('announcements')
        .update({
          ...updates,
          updated_at: new Date().toISOString(),
        })
        .eq('id', announcementId)
        .select()
        .single();

      if (error) throw error;
      return data as unknown as Announcement;
    } catch (error) {
      console.error('Update announcement error:', error);
      throw error;
    }
  }

  /**
   * Delete an announcement
   */
  static async deleteAnnouncement(announcementId: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('announcements')
        .delete()
        .eq('id', announcementId);

      if (error) throw error;
    } catch (error) {
      console.error('Delete announcement error:', error);
      throw error;
    }
  }

  /**
   * Get announcement analytics for a unit
   */
  static async getAnnouncementAnalytics(unitId: string): Promise<AnnouncementAnalytics[]> {
    try {
      const announcements = await this.getGroupAnnouncements(unitId, unitId, unitId);
      return announcements.map((announcement) => ({
        id: announcement.id,
        title: announcement.title,
        posted_at: announcement.created_at,
        total_members: 0,
        read_count: 0,
        unread_count: 0,
        read_percentage: 0,
      }));
    } catch (error) {
      console.error('Get announcement analytics error:', error);
      throw error;
    }
  }

  // ==================== INVITE CODES ====================

  /**
   * Generate a new invite code for a unit
   */
  static async generateInviteCode(
    unitId: string,
    maxUses: number = 50,
    expiresHours: number = 24
  ): Promise<InviteCode> {
    try {
      const user = await SupabaseHelper.getCurrentUser();
      if (!user) throw new Error('User not authenticated');

      // Generate 4-character permutation code
      const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
      let code = '';
      for (let i = 0; i < 4; i++) {
        code += chars.charAt(Math.floor(Math.random() * chars.length));
      }
      const expiresAt = new Date(Date.now() + expiresHours * 60 * 60 * 1000).toISOString();

      const { data, error } = await supabase
        .from('invite_codes')
        .insert({
          unit_id: unitId,
          code,
          created_by: user.id,
          max_uses: maxUses,
          expires_at: expiresAt,
        })
        .select()
        .single();

      if (error) throw error;
      return data as unknown as InviteCode;
    } catch (error) {
      console.error('Generate invite code error:', error);
      throw error;
    }
  }

  /**
   * Get active invite codes for a unit
   */
  static async getUnitInviteCodes(unitId: string): Promise<InviteCode[]> {
    try {
      const { data, error } = await supabase
        .from('invite_codes')
        .select('*')
        .eq('unit_id', unitId)
        .eq('is_active', true)
        .or('expires_at.gt.now(),expires_at.is.null')
        .order('created_at', { ascending: false });

      if (error) throw error;
      return (data || []) as unknown as InviteCode[];
    } catch (error) {
      console.error('Get invite codes error:', error);
      throw error;
    }
  }

  /**
   * Revoke an invite code
   */
  static async revokeInviteCode(codeId: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('invite_codes')
        .update({ is_active: false })
        .eq('id', codeId);

      if (error) throw error;
    } catch (error) {
      console.error('Revoke invite code error:', error);
      throw error;
    }
  }

  // ==================== MEMBER MANAGEMENT ====================

  /**
   * Get all members of a unit
   */
  static async getUnitMembers(unitId: string): Promise<UnitMember[]> {
    try {
      const { data, error } = await supabase
        .from('unit_enrollments')
        .select(`
          user_id,
          role,
          joined_at,
          users!inner(
            id,
            email,
            full_name,
            student_id,
            is_active
          )
        `)
        .eq('unit_id', unitId)
        .order('joined_at', { ascending: false });

      if (error) throw error;

      return (data || []).map((member: any) => ({
        id: member.users.id,
        email: member.users.email,
        full_name: member.users.full_name,
        student_id: member.users.student_id,
        role: member.role as 'student' | 'class_rep' | 'lecturer',
        joined_at: member.joined_at,
        is_active: member.users.is_active,
      }));
    } catch (error) {
      console.error('Get unit members error:', error);
      throw error;
    }
  }

  /**
   * Remove a member from a unit
   */
  static async removeMember(unitId: string, userId: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('unit_enrollments')
        .delete()
        .eq('unit_id', unitId)
        .eq('user_id', userId);

      if (error) throw error;
    } catch (error) {
      console.error('Remove member error:', error);
      throw error;
    }
  }

  /**
   * Update member role
   */
  static async updateMemberRole(
    unitId: string,
    userId: string,
    newRole: 'student' | 'class_rep' | 'lecturer'
  ): Promise<void> {
    try {
      // If assigning class_rep role, first remove class_rep from others in the same unit
      if (newRole === 'class_rep') {
        await supabase
          .from('unit_enrollments')
          .update({ role: 'student' })
          .eq('unit_id', unitId)
          .eq('role', 'class_rep');
      }

      const { error } = await supabase
        .from('unit_enrollments')
        .update({ role: newRole })
        .eq('unit_id', unitId)
        .eq('user_id', userId);

      if (error) throw error;
    } catch (error) {
      console.error('Update member role error:', error);
      throw error;
    }
  }

  // ==================== FILE VAULT MANAGEMENT ====================

  /**
   * Get all files for a unit
   */
  static async getUnitFiles(unitId: string): Promise<VaultFile[]> {
    try {
      const { data, error } = await supabase
        .from('files')
        .select(`
          *,
          uploader:users(full_name)
        `)
        .eq('unit_id', unitId)
        .order('created_at', { ascending: false });

      if (error) throw error;

      return (data || []).map((file: any) => ({
        id: file.id,
        unit_id: file.unit_id,
        uploader_id: file.uploader_id,
        title: file.title,
        description: file.description,
        file_url: file.file_url,
        file_type: file.file_type,
        file_size: file.file_size,
        tags: file.tags || [],
        category: file.category,
        is_public: file.is_public,
        download_count: file.download_count,
        created_at: file.created_at,
        updated_at: file.updated_at,
        uploader_name: file.uploader?.full_name || 'Unknown',
      }));
    } catch (error) {
      console.error('Get unit files error:', error);
      throw error;
    }
  }

  /**
   * Upload a file to the vault
   */
  static async uploadFile(
    unitId: string,
    fileUri: string,
    fileName: string,
    fileType: string,
    fileSize: number,
    title: string,
    description?: string,
    tags: string[] = [],
    category: 'notes' | 'assignment' | 'exam' | 'slides' | 'other' = 'other',
    isPublic: boolean = true
  ): Promise<VaultFile> {
    try {
      const user = await SupabaseHelper.getCurrentUser();
      if (!user) throw new Error('User not authenticated');

      // Upload file to storage
      const filePath = `${unitId}/${Date.now()}-${fileName}`;
      const formData = new FormData();
      formData.append('file', {
        uri: fileUri,
        type: fileType,
        name: fileName,
      } as any);

      const { data: uploadData, error: uploadError } = await supabase.storage
        .from('vault-files')
        .upload(filePath, formData);

      if (uploadError) throw uploadError;

      // Get public URL
      const { data: { publicUrl } } = supabase.storage
        .from('vault-files')
        .getPublicUrl(filePath);

      // Create file record
      const { data, error } = await supabase
        .from('files')
        .insert({
          unit_id: unitId,
          uploader_id: user.id,
          title,
          description,
          file_url: publicUrl,
          file_type: fileType,
          file_size: fileSize,
          tags,
          category,
          is_public: isPublic,
        })
        .select()
        .single();

      if (error) throw error;
      return data as unknown as VaultFile;
    } catch (error) {
      console.error('Upload file error:', error);
      throw error;
    }
  }

  /**
   * Update file metadata
   */
  static async updateFile(
    fileId: string,
    updates: Partial<{
      title: string;
      description: string;
      tags: string[];
      category: 'notes' | 'assignment' | 'exam' | 'slides' | 'other';
      is_public: boolean;
    }>
  ): Promise<VaultFile> {
    try {
      const { data, error } = await supabase
        .from('files')
        .update({
          ...updates,
          updated_at: new Date().toISOString(),
        })
        .eq('id', fileId)
        .select()
        .single();

      if (error) throw error;
      return data as unknown as VaultFile;
    } catch (error) {
      console.error('Update file error:', error);
      throw error;
    }
  }

  /**
   * Join a unit using invite code
   */
  static async joinUnitWithCode(code: string): Promise<{ success: boolean; unitName?: string; error?: string }> {
    try {
      const user = await SupabaseHelper.getCurrentUser();
      if (!user) throw new Error('User not authenticated');

      // Find active invite code with unit and class info
      const { data: inviteData, error } = await supabase
        .from('invite_codes')
        .select(`
          unit_id,
          code,
          max_uses,
          uses_count,
          expires_at,
          units!inner (
            name,
            class_id
          )
        `)
        .eq('code', code.toUpperCase())
        .eq('is_active', true)
        .single();

      if (error || !inviteData) {
        return { success: false, error: 'Invalid or expired invite code' };
      }

      // Check if code has expired
      if (inviteData.expires_at && new Date(inviteData.expires_at) < new Date()) {
        return { success: false, error: 'Invite code has expired' };
      }

      // Check if code has reached max uses
      if (inviteData.uses_count >= inviteData.max_uses) {
        return { success: false, error: 'Invite code has reached maximum uses' };
      }

      // Check if user is already enrolled in this unit
      const { data: existingEnrollment } = await supabase
        .from('enrollments')
        .select('*')
        .eq('user_id', user.id)
        .eq('unit_id', inviteData.unit_id)
        .eq('is_active', true)
        .maybeSingle();

      if (existingEnrollment) {
        return { success: false, error: 'You are already enrolled in this unit' };
      }

      const unitData = (inviteData as any).units;
      const classId = unitData?.class_id;

      // Enroll user in the unit
      const { error: enrollmentError } = await supabase
        .from('enrollments')
        .insert({
          user_id: user.id,
          unit_id: inviteData.unit_id,
          role: 'student',
          is_active: true,
          enrolled_at: new Date().toISOString(),
        });

      if (enrollmentError) {
        console.error('Enrollment error:', enrollmentError);
        return { success: false, error: 'Failed to enroll in unit' };
      }

      // Also enroll in class_enrollments if class_id exists
      if (classId) {
        const { error: classEnrollmentError } = await supabase
          .from('class_enrollments')
          .upsert({
            user_id: user.id,
            class_id: classId,
            role: 'student',
            is_active: true,
          }, { onConflict: 'user_id,class_id' });

        if (classEnrollmentError) {
          console.warn('Class enrollment warning:', classEnrollmentError);
          // Don't fail the whole operation if class enrollment fails
        }
      }

      // Increment usage count
      await supabase
        .from('invite_codes')
        .update({ uses_count: inviteData.uses_count + 1 })
        .eq('id', (inviteData as any).id);

      return {
        success: true,
        unitName: unitData?.name || 'Unknown Unit',
        error: undefined
      };
    } catch (error: any) {
      console.error('Join unit error:', error);
      return { success: false, error: 'Failed to join unit. Please try again.' };
    }
  }

  /**
   * Delete a file from the vault
   */
  static async deleteFile(fileId: string): Promise<void> {
    try {
      // Get file info first
      const { data: file } = await supabase
        .from('files')
        .select('file_url')
        .eq('id', fileId)
        .single();

      const fileAny = file as unknown as { file_url?: string } | null;

      if (fileAny?.file_url) {
        // Extract file path from URL
        const urlParts = fileAny.file_url.split('/');
        const filePath = urlParts.slice(-2).join('/');

        // Delete from storage
        await supabase.storage
          .from('vault-files')
          .remove([filePath]);
      }

      // Delete record
      const { error } = await supabase
        .from('files')
        .delete()
        .eq('id', fileId);

      if (error) throw error;
    } catch (error) {
      console.error('Delete file error:', error);
      throw error;
    }
  }

  /**
   * Get file statistics for a unit
   */
  static async getFileStatistics(unitId: string): Promise<{
    totalFiles: number;
    totalSize: number;
    categories: Record<string, number>;
    recentUploads: number;
  }> {
    try {
      const { data: files } = await supabase
        .from('files')
        .select('file_size, category, created_at')
        .eq('unit_id', unitId);

      if (!files) {
        return {
          totalFiles: 0,
          totalSize: 0,
          categories: {},
          recentUploads: 0,
        };
      }

      const totalFiles = files.length;
      const totalSize = files.reduce((sum: number, file: any) => sum + ((file as any).file_size || 0), 0);
      
      const categories: Record<string, number> = {};
      files.forEach((file: any) => {
        categories[file.category] = (categories[file.category] || 0) + 1;
      });

      // Recent uploads (last 7 days)
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const recentUploads = files.filter((file: any) => 
        new Date(file.created_at) > sevenDaysAgo
      ).length;

      return {
        totalFiles,
        totalSize,
        categories,
        recentUploads,
      };
    } catch (error) {
      console.error('Get file statistics error:', error);
      throw error;
    }
  }
}
