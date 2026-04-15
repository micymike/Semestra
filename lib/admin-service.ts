import { supabase, SupabaseHelper } from './supabase-client';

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
  class_id: string | null;
  code: string;
  created_by: string;
  max_uses: number;
  uses_count: number;
  expires_at: string;
  is_active: boolean;
  is_class_rep: boolean;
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
  uploader_name?: string;
}

export class AdminService {

  // ==================== PERMISSIONS ====================

  static async canManageUnit(unitId: string): Promise<boolean> {
    try {
      const user = await SupabaseHelper.getCurrentUser();
      if (!user) return false;

      const { data } = await supabase
        .from('unit_enrollments')
        .select('role')
        .eq('user_id', user.id)
        .eq('unit_id', unitId)
        .maybeSingle();

      return (data as any)?.role === 'class_rep' || (data as any)?.role === 'lecturer';
    } catch (error) {
      console.error('Permission check error:', error);
      return false;
    }
  }

  // ==================== ANNOUNCEMENTS ====================

  static async getGroupAnnouncements(
    courseId: string,
    periodId: string | null,
    unitId: string | null
  ): Promise<Announcement[]> {
    try {
      let query = (supabase as any)
        .from('announcements')
        .select(`*, users!announcements_author_id_public_fkey(full_name)`)
        .eq('course_id', courseId)
        .order('created_at', { ascending: false });

      if (periodId) query = query.eq('period_id', periodId);
      if (unitId !== undefined) query = query.is('unit_id', unitId);

      const { data, error } = await query;
      if (error) throw error;

      return (data || []).map((a: any) => ({
        id: a.id,
        period_id: a.period_id,
        group_id: '',
        unit_id: a.unit_id ?? null,
        author_id: a.author_id,
        title: a.title,
        content: a.content,
        is_pinned: a.is_pinned,
        priority: a.priority,
        file_attachments: a.file_attachments || [],
        created_at: a.created_at,
        updated_at: a.updated_at,
        author_name: a.users?.full_name || 'Unknown',
      }));
    } catch (error) {
      console.error('Get announcements error:', error);
      throw error;
    }
  }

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

      const announcementData = {
        period_id: periodId,
        group_id: groupId,
        unit_id: unitId,
        author_id: user.id,
        title,
        content,
        is_pinned: isPinned,
        priority,
      };

      const { data, error } = await supabase
        .from('announcements')
        .insert({
          ...announcementData,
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
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq('id', announcementId)
        .select()
        .maybeSingle();

      if (error) throw error;
      return data as unknown as Announcement;
    } catch (error) {
      console.error('Update announcement error:', error);
      throw error;
    }
  }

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

  static async getAnnouncementAnalytics(unitId: string): Promise<AnnouncementAnalytics[]> {
    try {
      const announcements = await this.getGroupAnnouncements(unitId, null, null);
      return announcements.map((a) => ({
        id: a.id,
        title: a.title,
        posted_at: a.created_at,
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
   * Class rep generates a code tied to their class to invite students.
   */
  static async generateClassInviteCode(
    classId: string,
    maxUses: number = 999999  // effectively unlimited
  ): Promise<InviteCode> {
    try {
      const user = await SupabaseHelper.getCurrentUser();
      if (!user) throw new Error('User not authenticated');

      // Get the class details to use the actual class code
      const { data: classData, error: classError } = await supabase
        .from('classes')
        .select('code')
        .eq('id', classId)
        .maybeSingle();

      if (classError || !classData) {
        throw new Error('Class not found');
      }

      // Use the actual class code as the invite code
      const code = classData.code;

      const { data, error } = await supabase
        .from('invite_codes')
        .insert({
          class_id: classId,
          code,
          created_by: user.id,
          max_uses: 999999,
          expires_at: null,      // never expires
          is_class_rep: false,
        })
        .select()
        .maybeSingle();

      if (error) throw error;
      return data as unknown as InviteCode;
    } catch (error) {
      console.error('Generate class invite code error:', error);
      throw error;
    }
  }

  /**
   * Redeem any invite code.
   * CR codes → assign class_rep role only, no enrollment.
   * Class codes → enroll user into the class.
   */
  static async joinWithCode(
    code: string
  ): Promise<{ success: boolean; message?: string; error?: string }> {
    try {
      const user = await SupabaseHelper.getCurrentUser();
      if (!user) throw new Error('User not authenticated');

      console.log('[AdminService] Looking up code:', code.toUpperCase());
      
      const { data: invite, error: fetchError } = await supabase
        .from('invite_codes')
        .select('id, class_id, is_class_rep, max_uses, uses_count, expires_at, is_active')
        .eq('code', code.toUpperCase())
        .eq('is_active', true)
        .maybeSingle();

      console.log('[AdminService] Fetch result:', { invite, fetchError });

      if (fetchError || !invite) {
        console.log('[AdminService] Code not found or error:', fetchError);
        return { success: false, error: 'Invalid or expired invite code' };
      }

      const expiresAt = (invite as any).expires_at;
      const now = new Date();
      const expiresDate = new Date(expiresAt);
      
      console.log('[AdminService] Expiration check:', { 
        expiresAt, 
        now: now.toISOString(), 
        expiresDate: expiresDate.toISOString(), 
        isExpired: expiresDate < now 
      });

      if (expiresAt && expiresDate < now) {
        console.log('[AdminService] Code expired - returning error');
        return { success: false, error: 'Invite code has expired' };
      }

      if ((invite as any).uses_count >= (invite as any).max_uses) {
        return { success: false, error: 'Invite code has reached maximum uses' };
      }

      // ── Class rep code: assign role only ──
      if ((invite as any).is_class_rep) {
        const { error: roleErr } = await supabase
          .from('users')
          .update({ role: 'class_rep' })
          .eq('id', user.id);

        if (roleErr) {
          return { success: false, error: 'Failed to assign class rep role' };
        }

        await supabase
          .from('invite_codes')
          .update({ uses_count: (invite as any).uses_count + 1 })
          .eq('id', (invite as any).id);

        return { success: true, message: 'You are now a class representative' };
      }

      // ── Student class code: enroll into class ──
      if (!(invite as any).class_id) {
        return { success: false, error: 'Invalid invite code' };
      }

      const { data: existing } = await supabase
        .from('class_enrollments')
        .select('id')
        .eq('user_id', user.id)
        .eq('class_id', (invite as any).class_id)
        .eq('is_active', true)
        .maybeSingle();

      if (existing) {
        return { success: false, error: 'You are already enrolled in this class' };
      }

      const { error: enrollErr } = await supabase
        .from('class_enrollments')
        .insert({
          user_id: user.id,
          class_id: (invite as any).class_id,
          role: 'student',
          is_active: true,
          joined_at: new Date().toISOString(),
        });

      if (enrollErr) {
        return { success: false, error: 'Failed to enroll in class' };
      }

      const { data: classData } = await supabase
        .from('classes')
        .select('name')
        .eq('id', (invite as any).class_id)
        .maybeSingle();

      await supabase
        .from('invite_codes')
        .update({ uses_count: (invite as any).uses_count + 1 })
        .eq('id', (invite as any).id);

      return {
        success: true,
        message: `Joined ${(classData as any)?.name ?? 'class'} successfully`,
      };
    } catch (error) {
      console.error('Join with code error:', error);
      return { success: false, error: 'Failed to redeem code. Please try again.' };
    }
  }

  
  /**
   * Get all active student invite codes for a class.
   */
  static async getClassInviteCodes(classId: string): Promise<InviteCode[]> {
    try {
      const { data, error } = await supabase
        .from('invite_codes')
        .select('*')
        .eq('class_id', classId)
        .eq('is_class_rep', false)
        .eq('is_active', true)
        .order('created_at', { ascending: false });

      if (error) throw error;
      return (data || []) as unknown as InviteCode[];
    } catch (error) {
      console.error('Get class invite codes error:', error);
      throw error;
    }
  }

  /**
   * Get all active class representative invite codes (global).
   */
  static async getClassRepInviteCodes(): Promise<InviteCode[]> {
    try {
      const { data, error } = await supabase
        .from('invite_codes')
        .select('*')
        .eq('is_class_rep', true)
        .eq('is_active', true)
        .order('created_at', { ascending: false });

      if (error) throw error;
      return (data || []) as unknown as InviteCode[];
    } catch (error) {
      console.error('Get class rep invite codes error:', error);
      throw error;
    }
  }

  /**
   * Revoke any invite code.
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

  static async getUnitMembers(unitId: string): Promise<UnitMember[]> {
    try {
      const { data, error } = await supabase
        .from('unit_enrollments')
        .select(`
          user_id, role, joined_at,
          users!inner(id, email, full_name, student_id, is_active)
        `)
        .eq('unit_id', unitId)
        .order('joined_at', { ascending: false });

      if (error) throw error;

      return (data || []).map((m: any) => ({
        id: m.users.id,
        email: m.users.email,
        full_name: m.users.full_name,
        student_id: m.users.student_id,
        role: m.role as 'student' | 'class_rep' | 'lecturer',
        joined_at: m.joined_at,
        is_active: m.users.is_active,
      }));
    } catch (error) {
      console.error('Get unit members error:', error);
      throw error;
    }
  }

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

  static async updateMemberRole(
    unitId: string,
    userId: string,
    newRole: 'student' | 'class_rep' | 'lecturer'
  ): Promise<void> {
    try {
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

  // ==================== FILE VAULT ====================

  static async getUnitFiles(unitId: string): Promise<VaultFile[]> {
    try {
      const { data, error } = await supabase
        .from('files')
        .select(`*, uploader:users(full_name)`)
        .eq('unit_id', unitId)
        .order('created_at', { ascending: false });

      if (error) throw error;

      return (data || []).map((f: any) => ({
        id: f.id,
        unit_id: f.unit_id,
        uploader_id: f.uploader_id,
        title: f.title,
        description: f.description,
        file_url: f.file_url,
        file_type: f.file_type,
        file_size: f.file_size,
        tags: f.tags || [],
        category: f.category,
        is_public: f.is_public,
        download_count: f.download_count,
        created_at: f.created_at,
        updated_at: f.updated_at,
        uploader_name: f.uploader?.full_name || 'Unknown',
      }));
    } catch (error) {
      console.error('Get unit files error:', error);
      throw error;
    }
  }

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

      const filePath = `${unitId}/${Date.now()}-${fileName}`;
      const formData = new FormData();
      formData.append('file', { uri: fileUri, type: fileType, name: fileName } as any);

      const { error: uploadError } = await supabase.storage
        .from('vault-files')
        .upload(filePath, formData);

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('vault-files')
        .getPublicUrl(filePath);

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
          tags: tags || [],
          category,
          is_public: isPublic,
          download_count: 0,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .select()
        .maybeSingle();

      if (error) throw error;
      return data as unknown as VaultFile;
    } catch (error) {
      console.error('Upload file error:', error);
      throw error;
    }
  }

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
        .update({ ...updates, updated_at: new Date().toISOString() })
        .eq('id', fileId)
        .select()
        .maybeSingle();

      if (error) throw error;
      return data as unknown as VaultFile;
    } catch (error) {
      console.error('Update file error:', error);
      throw error;
    }
  }

  static async deleteFile(fileId: string): Promise<void> {
    try {
      const { data: file } = await supabase
        .from('files')
        .select('file_url')
        .eq('id', fileId)
        .maybeSingle();

      if ((file as any)?.file_url) {
        const urlParts = (file as any).file_url.split('/');
        const filePath = urlParts.slice(-2).join('/');
        await supabase.storage.from('vault-files').remove([filePath]);
      }

      const { error } = await supabase.from('files').delete().eq('id', fileId);
      if (error) throw error;
    } catch (error) {
      console.error('Delete file error:', error);
      throw error;
    }
  }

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

      if (!files) return { totalFiles: 0, totalSize: 0, categories: {}, recentUploads: 0 };

      const totalFiles = files.length;
      const totalSize = files.reduce((sum: number, f: any) => sum + (f.file_size || 0), 0);

      const categories: Record<string, number> = {};
      files.forEach((f: any) => {
        categories[f.category] = (categories[f.category] || 0) + 1;
      });

      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const recentUploads = files.filter(
        (f: any) => new Date(f.created_at) > sevenDaysAgo
      ).length;

      return { totalFiles, totalSize, categories, recentUploads };
    } catch (error) {
      console.error('Get file statistics error:', error);
      throw error;
    }
  }
}