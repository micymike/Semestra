import { supabase } from './supabase-client';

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

export class InviteCodeService {
  static async getInviteCodesByCreator(userId: string): Promise<InviteCode[]> {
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

  static async getInviteCodeByCode(code: string): Promise<InviteCode | null> {
    try {
      const { data, error } = await supabase
        .from('invite_codes')
        .select('*')
        .eq('code', code.toUpperCase())
        .eq('is_active', true)
        .single();

      if (error) throw error;
      return data;
    } catch (error) {
      console.error('Error fetching invite code by code:', error);
      return null;
    }
  }

  static async useInviteCode(code: string, userId: string): Promise<boolean> {
    try {
      // First check if code exists and is valid
      const inviteCode = await this.getInviteCodeByCode(code);
      if (!inviteCode) {
        throw new Error('Invalid invite code');
      }

      // Check if expired
      if (new Date(inviteCode.expires_at) < new Date()) {
        throw new Error('Invite code has expired');
      }

      // Check if max uses reached
      if (inviteCode.uses_count >= inviteCode.max_uses) {
        throw new Error('Invite code has reached maximum uses');
      }

      // Increment usage count
      const { error: updateError } = await supabase
        .from('invite_codes')
        .update({ uses_count: inviteCode.uses_count + 1 })
        .eq('id', inviteCode.id);

      if (updateError) throw updateError;

      // TODO: Add user to the unit/class based on the invite code's unit_id
      // This would involve adding the user to the appropriate class or unit

      return true;
    } catch (error) {
      console.error('Error using invite code:', error);
      throw error;
    }
  }

  static generateShareableLink(code: string): string {
    return `https://semestra.app/join/${code}`;
  }

  static async getInviteCodesForUnit(unitId: string): Promise<InviteCode[]> {
    try {
      const { data, error } = await supabase
        .from('invite_codes')
        .select('*')
        .eq('unit_id', unitId)
        .eq('is_active', true)
        .order('created_at', { ascending: false });

      if (error) throw error;
      return data || [];
    } catch (error) {
      console.error('Error fetching invite codes for unit:', error);
      return [];
    }
  }

  static async getCourseDetailsByInviteCode(code: string): Promise<any> {
    try {
      // First get the invite code details
      const inviteCode = await this.getInviteCodeByCode(code);
      if (!inviteCode) {
        throw new Error('Invalid invite code');
      }

      // Get course details from unit_id
      const { data: unitData, error: unitError } = await supabase
        .from('units')
        .select(`
          *,
          courses (
            id,
            code,
            name,
            description,
            duration
          )
        `)
        .eq('id', inviteCode.unit_id)
        .single();

      if (unitError) throw unitError;
      if (!unitData?.courses) {
        throw new Error('Course not found for this invite code');
      }

      // Get all units for this course
      const { data: courseUnits, error: unitsError } = await supabase
        .from('units')
        .select('*')
        .eq('course_id', unitData.courses.id)
        .order('code');

      if (unitsError) throw unitsError;

      return {
        course: unitData.courses,
        unit: unitData,
        units: courseUnits || [],
        inviteCode: inviteCode
      };
    } catch (error) {
      console.error('Error fetching course details by invite code:', error);
      throw error;
    }
  }
}
