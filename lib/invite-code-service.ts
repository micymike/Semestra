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

  static getInviteCodeByCode = async (code: string): Promise<InviteCode | null> => {
    try {
      console.log('Fetching invite code:', code.toUpperCase());
      
      const { data, error } = await supabase
        .from('invite_codes')
        .select('*')
        .eq('code', code.toUpperCase())
        .maybeSingle();

      console.log('Supabase result:', { data, error });
      
      if (error) {
        console.error('Supabase error fetching code:', error);
        return null;
      }
      
      console.log('Returning invite code:', data);
      
      // Manual check for is_active since we removed the filter
      if (data && !data.is_active) {
        console.log('Code found but is not active:', data);
        return null;
      }
      
      return data;
    } catch (error) {
      console.error('Error fetching invite code:', error);
      return null;
    }
  }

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

  static useInviteCode = async (code: string, userId: string): Promise<boolean> => {
    try {
      const inviteCode = await this.getInviteCodeByCode(code);
      if (!inviteCode) throw new Error('Invalid invite code');

      // Only check expiry if expires_at is actually set
      if (inviteCode.expires_at && new Date(inviteCode.expires_at) < new Date()) {
        throw new Error('Invite code has expired');
      }

      // Only check max uses if max_uses is set
      if (inviteCode.max_uses && inviteCode.uses_count >= inviteCode.max_uses) {
        throw new Error('Invite code has reached maximum uses');
      }

      await supabase
        .from('invite_codes')
        .update({ uses_count: inviteCode.uses_count + 1 })
        .eq('id', inviteCode.id);

      return true;
    } catch (error) {
      console.error('Error using invite code:', error);
      throw error;
    }
  }

  static joinWithCode = async (code: string, userId: string): Promise<boolean> => {
    try {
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

  static getInviteCodesByCreator = async (userId: string): Promise<InviteCode[]> => {
    try {
      const { data, error } = await supabase
        .from('invite_codes')
        .select('*')
        .eq('created_by', userId)
        .eq('is_active', true)
        .order('created_at', { ascending: false });

      if (error) throw error;
      return data || [];
    } catch (error) {
      console.error('Error fetching invite codes:', error);
      return [];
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
