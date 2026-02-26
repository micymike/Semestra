import { supabase, SupabaseHelper } from './supabase-client';

type Role = 'student' | 'class_rep' | 'admin' | 'lecturer' | 'super_admin';

interface ClassRepRegistration {
  email: string;
  fullName: string;
  studentId: string;
  institutionEmail: string;
  department: string;
  cohort: string;
}

interface StudentJoinRequest {
  email: string;
  fullName: string;
  studentId: string;
  unitId: string;
  message?: string;
}

interface GeneratedCredentials {
  email: string;
  temporaryPassword: string;
  role: Role;
  unitName?: string;
}

export class EnhancedAuthService {
  private readonly TEMP_PASSWORD_LENGTH = 12;

  private generateTemporaryPassword(): string {
    const charset = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%';
    return Array.from(crypto.getRandomValues(new Uint32Array(this.TEMP_PASSWORD_LENGTH)))
      .map((x) => charset[x % charset.length])
      .join('');
  }

  private async upsertPublicUser(params: {
    id: string;
    email: string;
    full_name: string;
    student_id?: string | null;
    role: Role;
    is_active?: boolean;
  }): Promise<void> {
    const { error } = await supabase
      .from('users')
      .upsert(
        {
          id: params.id,
          email: params.email,
          full_name: params.full_name,
          student_id: params.student_id ?? null,
          role: params.role,
          is_active: params.is_active ?? true,
        } as any,
        { onConflict: 'id' }
      );

    if (error) throw error;
  }

  async authenticateSuperAdmin(email: string, password: string): Promise<{ success: boolean; user?: any; error?: string }> {
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) return { success: false, error: error.message };

      const authUser = data.user;
      const { data: dbUser, error: dbError } = await supabase
        .from('users')
        .select('id, role, is_active')
        .eq('id', authUser.id)
        .maybeSingle();

      if (dbError) return { success: false, error: dbError.message };
      const dbUserAny = dbUser as any;

      if (!dbUserAny) return { success: false, error: 'User profile not found' };
      if (dbUserAny.is_active === false) return { success: false, error: 'Account is inactive' };
      if (dbUserAny.role !== 'super_admin' && dbUserAny.role !== 'admin') return { success: false, error: 'Unauthorized' };

      return { success: true, user: authUser };
    } catch (e: any) {
      return { success: false, error: e?.message ?? 'Authentication failed' };
    }
  }

  async registerClassRep(registration: ClassRepRegistration): Promise<{ success: boolean; message: string; requestId?: string }> {
    try {
      const { data, error } = await supabase
        .from('verification_requests')
        .insert({
          email: registration.email,
          verification_type: 'class_rep',
          additional_info: {
            full_name: registration.fullName,
            student_id: registration.studentId,
            institution_email: registration.institutionEmail,
            department: registration.department,
            cohort: registration.cohort,
          },
          status: 'pending',
          submitted_at: new Date().toISOString(),
        } as any)
        .select('id')
        .single();

      if (error) return { success: false, message: error.message };
      return { success: true, message: 'Class representative registration submitted. Awaiting verification.', requestId: (data as any)?.id };
    } catch (e: any) {
      return { success: false, message: e?.message ?? 'Registration failed' };
    }
  }

  async getPendingClassRepRequests(): Promise<
    {
      id: string;
      userId: string;
      email: string;
      fullName: string;
      institutionEmail: string;
      department: string;
      cohort: string;
      studentId: string;
      submittedAt: Date;
    }[]
  > {
    const { data, error } = await supabase
      .from('verification_requests')
      .select('*')
      .eq('verification_type', 'class_rep')
      .eq('status', 'pending')
      .order('submitted_at', { ascending: false });

    if (error) throw error;
    const rows = (data as any[]) ?? [];

    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id ?? '',
      email: r.email,
      fullName: r.additional_info?.full_name ?? '',
      institutionEmail: r.additional_info?.institution_email ?? '',
      department: r.additional_info?.department ?? '',
      cohort: r.additional_info?.cohort ?? '',
      studentId: r.additional_info?.student_id ?? '',
      submittedAt: new Date(r.submitted_at ?? r.created_at ?? new Date().toISOString()),
    }));
  }

  async processClassRepRequest(
    requestId: string,
    action: 'approve' | 'reject',
    reason?: string
  ): Promise<{ success: boolean; message: string }> {
    try {
      const { data: request, error: reqError } = await supabase
        .from('verification_requests')
        .select('*')
        .eq('id', requestId)
        .single();

      if (reqError || !request) return { success: false, message: 'Request not found' };
      const reqAny = request as any;

      if (action === 'reject') {
        const { error } = await supabase
          .from('verification_requests')
          .update({ status: 'rejected', processed_at: new Date().toISOString(), rejection_reason: reason ?? 'Rejected' } as any)
          .eq('id', requestId);
        if (error) return { success: false, message: error.message };
        return { success: true, message: 'Request rejected' };
      }

      const temporaryPassword = this.generateTemporaryPassword();
      const email = reqAny.email as string;
      const fullName = reqAny.additional_info?.full_name ?? email;
      const studentId = reqAny.additional_info?.student_id ?? null;

      const { data: authUser, error: authError } = await supabase.auth.admin.createUser({
        email,
        password: temporaryPassword,
        email_confirm: true,
        user_metadata: { full_name: fullName, role: 'class_rep', student_id: studentId },
      });

      if (authError || !authUser?.user) return { success: false, message: authError?.message ?? 'Failed to create user' };

      await this.upsertPublicUser({
        id: authUser.user.id,
        email,
        full_name: fullName,
        student_id: studentId,
        role: 'class_rep',
        is_active: true,
      });

      await supabase
        .from('verification_requests')
        .update({ status: 'approved', processed_at: new Date().toISOString(), processed_by: authUser.user.id } as any)
        .eq('id', requestId);

      return { success: true, message: `Approved. Credentials: ${email} / ${temporaryPassword}` };
    } catch (e: any) {
      return { success: false, message: e?.message ?? 'Processing failed' };
    }
  }

  async requestToJoinClass(request: StudentJoinRequest): Promise<{ success: boolean; message: string; requestId?: string }> {
    try {
      const { data, error } = await supabase
        .from('student_join_requests')
        .insert({
          email: request.email,
          full_name: request.fullName,
          student_id: request.studentId,
          unit_id: request.unitId,
          message: request.message ?? '',
          status: 'pending',
          created_at: new Date().toISOString(),
        } as any)
        .select('id')
        .single();

      if (error) return { success: false, message: error.message };
      return { success: true, message: 'Join request submitted. Awaiting approval.', requestId: (data as any)?.id };
    } catch (e: any) {
      return { success: false, message: e?.message ?? 'Join request failed' };
    }
  }

  async getPendingStudentRequests(classRepId: string): Promise<any[]> {
    const { data, error } = await supabase
      .from('student_join_requests')
      .select('*')
      .eq('status', 'pending')
      .order('created_at', { ascending: false });

    if (error) throw error;
    return (data as any[]) ?? [];
  }

  async processStudentRequest(
    requestId: string,
    classRepId: string,
    action: 'approve' | 'reject',
    reason?: string
  ): Promise<{ success: boolean; message: string; credentials?: GeneratedCredentials }> {
    try {
      const { data: request, error: fetchError } = await supabase
        .from('student_join_requests')
        .select('*')
        .eq('id', requestId)
        .single();

      if (fetchError || !request) return { success: false, message: 'Join request not found' };
      const reqAny = request as any;

      if (action === 'reject') {
        const { error } = await supabase
          .from('student_join_requests')
          .update({ status: 'rejected', processed_at: new Date().toISOString(), processed_by: classRepId, rejection_reason: reason ?? 'Rejected' } as any)
          .eq('id', requestId);
        if (error) return { success: false, message: error.message };
        return { success: true, message: 'Request rejected' };
      }

      const temporaryPassword = this.generateTemporaryPassword();

      const { data: authUser, error: authError } = await supabase.auth.admin.createUser({
        email: reqAny.email,
        password: temporaryPassword,
        email_confirm: true,
        user_metadata: { full_name: reqAny.full_name, role: 'student', student_id: reqAny.student_id, unit_id: reqAny.unit_id },
      });

      if (authError || !authUser?.user) return { success: false, message: authError?.message ?? 'Failed to create student account' };

      await this.upsertPublicUser({
        id: authUser.user.id,
        email: reqAny.email,
        full_name: reqAny.full_name,
        student_id: reqAny.student_id,
        role: 'student',
        is_active: true,
      });

      await supabase.from('unit_enrollments').insert({ user_id: authUser.user.id, unit_id: reqAny.unit_id, role: 'student', joined_at: new Date().toISOString() } as any);

      await supabase
        .from('student_join_requests')
        .update({ status: 'approved', processed_at: new Date().toISOString(), processed_by: classRepId } as any)
        .eq('id', requestId);

      const { data: unit } = await supabase.from('units').select('name').eq('id', reqAny.unit_id).maybeSingle();
      const unitAny = unit as any;

      return {
        success: true,
        message: 'Student approved and account created',
        credentials: {
          email: reqAny.email,
          temporaryPassword,
          role: 'student',
          unitName: unitAny?.name,
        },
      };
    } catch (e: any) {
      return { success: false, message: e?.message ?? 'Failed to process request' };
    }
  }

  async generateInvitationLink(classRepId: string, unitId: string, maxUses = 1): Promise<{ success: boolean; message: string; token?: string }> {
    try {
      const token = crypto.randomUUID();
      const { error } = await supabase
        .from('invitations')
        .insert({ token, unit_id: unitId, created_by: classRepId, max_uses: maxUses, uses_count: 0, expires_at: new Date(Date.now() + 1000 * 60 * 60 * 24 * 7).toISOString() } as any);
      if (error) return { success: false, message: error.message };
      return { success: true, message: 'Invitation link generated', token };
    } catch (e: any) {
      return { success: false, message: e?.message ?? 'Failed to generate invitation' };
    }
  }

  async processInvitationJoin(token: string, email: string, fullName: string, studentId: string): Promise<{ success: boolean; message: string }> {
    try {
      const { data: invitation, error } = await supabase.from('invitations').select('*').eq('token', token).single();
      if (error || !invitation) return { success: false, message: 'Invalid invitation token' };
      const invAny = invitation as any;

      if (invAny.expires_at && new Date(invAny.expires_at).getTime() < Date.now()) return { success: false, message: 'Invitation expired' };
      if (invAny.max_uses != null && invAny.uses_count != null && invAny.uses_count >= invAny.max_uses) return { success: false, message: 'Invitation has been used up' };

      const temporaryPassword = this.generateTemporaryPassword();

      const { data: authUser, error: authError } = await supabase.auth.admin.createUser({
        email,
        password: temporaryPassword,
        email_confirm: true,
        user_metadata: { full_name: fullName, role: 'student', student_id: studentId, unit_id: invAny.unit_id },
      });

      if (authError || !authUser?.user) return { success: false, message: authError?.message ?? 'Failed to create account' };

      await this.upsertPublicUser({ id: authUser.user.id, email, full_name: fullName, student_id: studentId, role: 'student', is_active: true });
      await supabase.from('unit_enrollments').insert({ user_id: authUser.user.id, unit_id: invAny.unit_id, role: 'student', joined_at: new Date().toISOString() } as any);
      await supabase.from('invitations').update({ uses_count: (invAny.uses_count ?? 0) + 1 } as any).eq('id', invAny.id);

      return { success: true, message: `Account created. Credentials: ${email} / ${temporaryPassword}` };
    } catch (e: any) {
      return { success: false, message: e?.message ?? 'Failed to join via invitation' };
    }
  }

  async changeStudentPassword(userId: string, currentPassword: string, newPassword: string): Promise<{ success: boolean; message: string }> {
    try {
      const user = await SupabaseHelper.getCurrentUser();
      if (!user || user.id !== userId) return { success: false, message: 'Unauthorized' };

      const { error: signInError } = await supabase.auth.signInWithPassword({ email: user.email ?? '', password: currentPassword });
      if (signInError) return { success: false, message: 'Current password is incorrect' };

      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) return { success: false, message: error.message };
      return { success: true, message: 'Password updated' };
    } catch (e: any) {
      return { success: false, message: e?.message ?? 'Password update failed' };
    }
  }
}

export const enhancedAuthService = new EnhancedAuthService();