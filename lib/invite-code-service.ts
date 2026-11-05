import { supabase } from './supabase-client';

export interface InviteCode {
  id: string;
  class_id: string | null;
  code: string;
  created_by: string;
  max_uses: number;
  uses_count: number;
  expires_at: string | null;
  is_active: boolean;
  is_class_rep: boolean;
  created_at: string;
}

export class InviteCodeService {

  // NOTE (single-code rule): students join with the permanent classes.code
  // directly — never expires. getClassDetailsByInviteCode + joinWithCode below
  // are the ONE live join path. The old per-row invite_codes lookups were
  // dead code and are removed so no second, expiring code path exists.

  static getClassDetailsByInviteCode = async (code: string): Promise<{
    classData: any;
    inviteCode: InviteCode;
  } | null> => {
    try {
      // First check if this is a class rep code (starts with CR)
      if (code.toUpperCase().startsWith('CR')) {
        // For class rep codes, no class data needed
        return { classData: null, inviteCode: null };
      }

      // For student codes, check class table directly
      const { data: classData, error: classError } = await supabase
        .from('classes')
        .select('id, code, name, course_name')
        .eq('code', code.toUpperCase())
        .maybeSingle();

      if (classError || !classData) {
        console.log('No class found for code:', code);
        return null;
      }

      return { classData, inviteCode: null };
    } catch (error) {
      console.error('Error fetching class details by code:', error);
      throw error;
    }
  }

  static joinWithCode = async (code: string, userId: string): Promise<boolean> => {
    try {
      // Single-code rule: the join key is ALWAYS classes.code (permanent).
      // No invite_codes lookup here on purpose — expiring rows must never
      // decide whether a student can join.
      // First check if this is a class rep code (starts with CR)
      if (code.toUpperCase().startsWith('CR')) {
        // For class rep codes, assign class_rep role
        const { error: roleError } = await supabase
          .from('users')
          .update({ role: 'class_rep' })
          .eq('id', userId);

        if (roleError) {
          throw new Error('Failed to assign class representative role');
        }

        return true;
      }

      // For student codes, check if class exists and enroll directly
      const { data: classData, error: classError } = await supabase
        .from('classes')
        .select('id, code, name, course_name')
        .eq('code', code.toUpperCase())
        .maybeSingle();

      if (classError || !classData) {
        throw new Error('Invalid class code');
      }

      // Check if user is already enrolled in this class
      const { data: existingEnrollment } = await supabase
        .from('class_enrollments')
        .select('id')
        .eq('user_id', userId)
        .eq('class_id', classData.id)
        .eq('is_active', true)
        .maybeSingle();

      if (existingEnrollment) {
        throw new Error('You are already enrolled in this class');
      }

      // Enroll the student in the class
      const { error: enrollError } = await supabase
        .from('class_enrollments')
        .insert({
          user_id: userId,
          class_id: classData.id,
          role: 'student',
          is_active: true,
          joined_at: new Date().toISOString(),
        });

      if (enrollError) {
        throw new Error('Failed to enroll in class');
      }

      return true;
    } catch (error) {
      console.error('Error joining class:', error);
      throw error;
    }
  }

  static async getUserClassEnrollments(userId: string): Promise<{
    id: string;
    code: string;
    name: string;
    course_name: string;
  } | null> {
    try {
      const { data: enrollments, error: enrollmentError } = await supabase
        .from('class_enrollments')
        .select('class_id, joined_at')
        .eq('user_id', userId)
        .eq('is_active', true)
        .order('joined_at', { ascending: false });

      if (enrollmentError) {
        console.error('[InviteCodeService] Error fetching enrollment:', enrollmentError);
        return null;
      }

      if (!enrollments || enrollments.length === 0) {
        console.warn('[InviteCodeService] No active enrollment found for user:', userId);
        return null;
      }

      const enrollment = enrollments[0];

      const { data: classData, error: classError } = await supabase
        .from('classes')
        .select('id, code, name, course_name')
        .eq('id', enrollment.class_id)
        .maybeSingle();

      if (classError) {
        console.error('[InviteCodeService] Error fetching class:', classError);
        return null;
      }

      if (!classData) {
        console.warn('[InviteCodeService] Class not found for enrollment:', enrollment.class_id);
        return null;
      }

      return classData;
    } catch (error) {
      console.error('[InviteCodeService] Error in getUserClassEnrollments:', error);
      return null;
    }
  }

  static generateShareableLink(code: string): string {
    return `https://semestra.app/join/${code}`;
  }

  // Class search (Nov 5): find by course name / class code / class-rep name.
  // Client-side only, no migration. Returns max 20 rows, deduped by class id.
  static searchClasses = async (query: string): Promise<{
    id: string;
    code: string;
    name: string;
    course_name: string;
    rep_name: string | null;
    member_count?: number;
  }[]> => {
    try {
      const q = query.trim();
      if (q.length < 2) return [];
      const like = `%${q}%`;

      // 1) Direct match: code / name / course_name
      const { data: directMatches } = await supabase
        .from('classes')
        .select('id, code, name, course_name, created_by')
        .or(`code.ilike.${like},name.ilike.${like},course_name.ilike.${like}`)
        .limit(20);

      // 2) Rep-name match: users who are reps with matching name/email -> their classes
      let repClassMatches: any[] = [];
      try {
        const { data: repUsers } = await supabase
          .from('users')
          .select('id, full_name, email')
          .or(`full_name.ilike.${like},email.ilike.${like}`)
          .in('role', ['class_rep', 'admin', 'super_admin'])
          .limit(10);

        if (repUsers && repUsers.length > 0) {
          const repIds = repUsers.map((u: any) => u.id);
          const { data: repClasses } = await supabase
            .from('classes')
            .select('id, code, name, course_name, created_by')
            .in('created_by', repIds)
            .limit(20);
          if (repClasses) repClassMatches = repClasses;
        }
      } catch {
        // Rep-name path is best-effort — direct matches still return.
      }

      const merged = new Map<string, any>();
      for (const c of [...(directMatches || []), ...repClassMatches]) {
        if (c && c.id && !merged.has(c.id)) merged.set(c.id, c);
      }
      const classes = Array.from(merged.values()).slice(0, 20);
      if (classes.length === 0) return [];

      // 3) Rep names via created_by -> users lookup (single batched query)
      let repNameById: Record<string, string> = {};
      try {
        const creatorIds = Array.from(new Set(classes.map((c) => c.created_by).filter(Boolean)));
        if (creatorIds.length > 0) {
          const { data: creators } = await supabase
            .from('users')
            .select('id, full_name')
            .in('id', creatorIds);
          for (const u of creators || []) {
            repNameById[(u as any).id] = (u as any).full_name || null;
          }
        }
      } catch {}

      // 4) Member counts (best-effort, one query per class would be slow — single IN query)
      let countByClass: Record<string, number> = {};
      try {
        const classIds = classes.map((c) => c.id);
        const { data: enrollments } = await supabase
          .from('class_enrollments')
          .select('class_id')
          .in('class_id', classIds)
          .eq('is_active', true);
        for (const e of enrollments || []) {
          const cid = (e as any).class_id;
          countByClass[cid] = (countByClass[cid] || 0) + 1;
        }
      } catch {}

      return classes.map((c) => ({
        id: c.id,
        code: c.code,
        name: c.name,
        course_name: c.course_name,
        rep_name: repNameById[c.created_by] || null,
        member_count: countByClass[c.id],
      }));
    } catch (error) {
      console.error('Error searching classes:', error);
      return [];
    }
  };
}
