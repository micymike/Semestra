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
}
