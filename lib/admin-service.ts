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

      const { data: userData } = await supabase
        .from('users')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();
      if ((userData as any)?.role === 'super_admin' || (userData as any)?.role === 'admin') {
        return true;
      }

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
  // NOTE (single-code rule): students join with the permanent classes.code
  // directly (InviteCodeService.joinWithCode) — never expires. The old
  // invite_codes mirror rows + the invite_codes join path were dead code that
  // only produced "expired" confusion, so they were removed. invite_codes
  // remains ONLY for class-rep promotion codes (CR prefix), managed below.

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