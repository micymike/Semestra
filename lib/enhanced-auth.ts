// Enhanced Authentication System with Super Admin, Class Rep Workflow, and Student Management
// Hardcoded super admin + class rep verification + student invitation system

import { supabase } from './supabase-client';
import { userVerificationService } from './user-verification';

// Super Admin Configuration (hardcoded)
const SUPER_ADMIN_CREDENTIALS = {
  email: 'admin@semestra.edu',
  password: 'SemestraAdmin2024!', // In production, use environment variables
  fullName: 'Semestra Super Administrator',
  role: 'admin' as const
};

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
  role: string;
  unitName?: string;
}

interface InvitationLink {
  id: string;
  unitId: string;
  classRepId: string;
  token: string;
  expiresAt: Date;
  maxUses: number;
  usedCount: number;
  isActive: boolean;
  createdAt: Date;
}

export class EnhancedAuthService {
  private readonly INVITATION_EXPIRY_HOURS = 72; // 3 days
  private readonly TEMP_PASSWORD_LENGTH = 12;

  /**
   * Super Admin Authentication
   */
  async authenticateSuperAdmin(email: string, password: string): Promise<{
    success: boolean;
    user?: any;
    error?: string;
  }> {
    try {
      if (email !== SUPER_ADMIN_CREDENTIALS.email || password !== SUPER_ADMIN_CREDENTIALS.password) {
        return { success: false, error: 'Invalid super admin credentials' };
      }

      // Check if super admin exists in database
      const { data: existingAdmin, error } = await supabase
        .from('users')
        .select('*')
        .eq('email', email)
        .eq('role', 'admin')
        .single();

      if (error && error.code !== 'PGRST116') { // PGRST116 = not found
        return { success: false, error: 'Database error' };
      }

      // Create super admin if doesn't exist
      if (!existingAdmin) {
        const { data: adminUser, error: createError } = await supabase.auth.admin.createUser({
          email: SUPER_ADMIN_CREDENTIALS.email,
          password: SUPER_ADMIN_CREDENTIALS.password,
          email_confirm: true,
          user_metadata: {
            full_name: SUPER_ADMIN_CREDENTIALS.fullName,
            role: SUPER_ADMIN_CREDENTIALS.role,
            is_super_admin: true
          }
        });

        if (createError) {
          return { success: false, error: 'Failed to create super admin' };
        }

        // Create user record
        await supabase
          .from('users')
          .insert({
            id: adminUser.user.id,
            email: SUPER_ADMIN_CREDENTIALS.email,
            fullName: SUPER_ADMIN_CREDENTIALS.fullName,
            role: SUPER_ADMIN_CREDENTIALS.role,
            isActive: true,
            verification_status: 'verified',
            verification_type: 'super_admin',
            verified_at: new Date().toISOString()
          });
      }

      // Authenticate with Supabase
      const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
        email: SUPER_ADMIN_CREDENTIALS.email,
        password: SUPER_ADMIN_CREDENTIALS.password
      });

      if (authError) {
        return { success: false, error: authError.message };
      }

      return { success: true, user: authData.user };
    } catch (error) {
      console.error('Super admin authentication error:', error);
      return { success: false, error: 'Authentication failed' };
    }
  }

  /**
   * Register Class Representative (pending verification)
   */
  async registerClassRep(registration: ClassRepRegistration): Promise<{
    success: boolean;
    message: string;
    requestId?: string;
  }> {
    try {
      // Check if user already exists
      const { data: existingUser } = await supabase
        .from('users')
        .select('id')
        .eq('email', registration.email)
        .single();

      if (existingUser) {
        return { success: false, message: 'User with this email already exists' };
      }

      // Validate institution email
      const domain = this.extractDomain(registration.institutionEmail);
      if (!userVerificationService.isAcademicDomain(domain)) {
        return { success: false, message: 'Invalid institutional email domain' };
      }

      // Create auth user (unverified)
      const { data: authUser, error: authError } = await supabase.auth.admin.createUser({
        email: registration.email,
        password: this.generateTemporaryPassword(),
        email_confirm: false, // Will be verified after approval
        user_metadata: {
          full_name: registration.fullName,
          role: 'class_rep',
          registration_type: 'class_rep_pending',
          student_id: registration.studentId,
          institution_email: registration.institutionEmail,
          department: registration.department,
          cohort: registration.cohort
        }
      });

      if (authError) {
        return { success: false, message: 'Failed to create user account' };
      }

      // Create user record with pending status
      const { error: userError } = await supabase
        .from('users')
        .insert({
          id: authUser.user.id,
          email: registration.email,
          fullName: registration.fullName,
          studentId: registration.studentId,
          role: 'class_rep',
          isActive: false, // Inactive until verified
          verification_status: 'pending',
          verification_type: 'class_rep',
          metadata: {
            institution_email: registration.institutionEmail,
            department: registration.department,
            cohort: registration.cohort,
            registration_pending: true
          }
        });

      if (userError) {
        return { success: false, message: 'Failed to create user record' };
      }

      // Create verification request for super admin
      const { data: verificationRequest, error: requestError } = await supabase
        .from('verification_requests')
        .insert({
          user_id: authUser.user.id,
          email: registration.email,
          verification_type: 'class_rep',
          additional_info: {
            institution_email: registration.institutionEmail,
            department: registration.department,
            cohort: registration.cohort,
            student_id: registration.studentId
          },
          status: 'pending',
          submitted_at: new Date().toISOString()
        })
        .select('id')
        .single();

      if (requestError) {
        return { success: false, message: 'Failed to create verification request' };
      }

      return { 
        success: true, 
        message: 'Class representative registration submitted. Awaiting super admin verification.',
        requestId: verificationRequest.id
      };
    } catch (error) {
      console.error('Class rep registration error:', error);
      return { success: false, message: 'Registration failed' };
    }
  }

  /**
   * Get pending class rep requests (for super admin)
   */
  async getPendingClassRepRequests(): Promise<Array<{
    id: string;
    userId: string;
    email: string;
    fullName: string;
    institutionEmail: string;
    department: string;
    cohort: string;
    studentId: string;
    submittedAt: Date;
  }>> {
    try {
      const { data: requests, error } = await supabase
        .from('verification_requests')
        .select(`
          id,
          user_id,
          email,
          additional_info,
          submitted_at,
          users!inner (
            full_name,
            metadata
          )
        `)
        .eq('verification_type', 'class_rep')
        .eq('status', 'pending')
        .order('submitted_at', { ascending: false });

      if (error) {
        throw new Error('Failed to fetch pending requests');
      }

      return requests?.map((req: any) => ({
        id: req.id,
        userId: req.user_id,
        email: req.email,
        fullName: req.users?.full_name || '',
        institutionEmail: req.additional_info?.institution_email || '',
        department: req.additional_info?.department || '',
        cohort: req.additional_info?.cohort || '',
        studentId: req.additional_info?.student_id || '',
        submittedAt: new Date(req.submitted_at)
      })) || [];
    } catch (error) {
      console.error('Error getting pending class rep requests:', error);
      return [];
    }
  }

  /**
   * Approve/Reject Class Rep Request (Super Admin)
   */
  async processClassRepRequest(
    requestId: string,
    action: 'approve' | 'reject',
    reason?: string
  ): Promise<{ success: boolean; message: string }> {
    try {
      const { data: request, error: fetchError } = await supabase
        .from('verification_requests')
        .select('*')
        .eq('id', requestId)
        .single();

      if (fetchError || !request) {
        return { success: false, message: 'Verification request not found' };
      }

      if (action === 'approve') {
        // Activate user account
        const { error: updateError } = await supabase
          .from('users')
          .update({
            isActive: true,
            verification_status: 'verified',
            verification_type: 'class_rep',
            verified_at: new Date().toISOString(),
            badge: 'class_rep_verified'
          })
          .eq('id', request.user_id);

        if (updateError) {
          return { success: false, message: 'Failed to approve class rep' };
        }

        // Send welcome email with login credentials
        await this.sendClassRepApprovalEmail(request.email);

        // Update verification request
        await supabase
          .from('verification_requests')
          .update({
            status: 'approved',
            processed_at: new Date().toISOString()
          })
          .eq('id', requestId);

        return { success: true, message: 'Class representative approved successfully' };
      } else {
        // Reject request
        await supabase
          .from('verification_requests')
          .update({
            status: 'rejected',
            processed_at: new Date().toISOString(),
            rejection_reason: reason || 'Request rejected'
          })
          .eq('id', requestId);

        return { success: true, message: 'Class representative request rejected' };
      }
    } catch (error) {
      console.error('Error processing class rep request:', error);
      return { success: false, message: 'Processing failed' };
    }
  }

  /**
   * Generate Invitation Link for Class Rep
   */
  async generateInvitationLink(
    classRepId: string,
    unitId: string,
    maxUses: number = 50
  ): Promise<{ success: boolean; link?: string; error?: string }> {
    try {
      // Verify class rep has permission for this unit
      const { data: enrollment, error: enrollmentError } = await supabase
        .from('unit_enrollments')
        .select('role')
        .eq('user_id', classRepId)
        .eq('unit_id', unitId)
        .single();

      if (enrollmentError || enrollment?.role !== 'lecturer') {
        return { success: false, error: 'No permission to create invitation for this unit' };
      }

      // Generate invitation token
      const token = this.generateInvitationToken();
      const expiresAt = new Date();
      expiresAt.setHours(expiresAt.getHours() + this.INVITATION_EXPIRY_HOURS);

      // Store invitation
      const { error: insertError } = await supabase
        .from('invitation_links')
        .insert({
          id: crypto.randomUUID(),
          unit_id: unitId,
          class_rep_id: classRepId,
          token,
          expires_at: expiresAt.toISOString(),
          max_uses: maxUses,
          used_count: 0,
          is_active: true,
          created_at: new Date().toISOString()
        });

      if (insertError) {
        return { success: false, error: 'Failed to create invitation link' };
      }

      const invitationLink = `${process.env.APP_URL || 'https://semestra.app'}/join?token=${token}`;

      return { success: true, link: invitationLink };
    } catch (error) {
      console.error('Error generating invitation link:', error);
      return { success: false, error: 'Failed to generate invitation' };
    }
  }

  /**
   * Student Join Request
   */
  async requestToJoinClass(request: StudentJoinRequest): Promise<{
    success: boolean;
    message: string;
    requestId?: string;
  }> {
    try {
      // Check if user already exists
      const { data: existingUser } = await supabase
        .from('users')
        .select('id')
        .eq('email', request.email)
        .single();

      if (existingUser) {
        return { success: false, message: 'User with this email already exists' };
      }

      // Get unit information
      const { data: unit, error: unitError } = await supabase
        .from('units')
        .select('name, code, semester_id, semesters!inner(name)')
        .eq('id', request.unitId)
        .single();

      if (unitError || !unit) {
        return { success: false, message: 'Unit not found' };
      }

      // Create join request
      const { data: joinRequest, error: requestError } = await supabase
        .from('student_join_requests')
        .insert({
          id: crypto.randomUUID(),
          unit_id: request.unitId,
          email: request.email,
          full_name: request.fullName,
          student_id: request.studentId,
          message: request.message || '',
          status: 'pending',
          created_at: new Date().toISOString()
        })
        .select('id')
        .single();

      if (requestError) {
        return { success: false, message: 'Failed to create join request' };
      }

      // Notify class reps of the unit
      await this.notifyClassRepsOfJoinRequest(request.unitId, joinRequest.id);

      return { 
        success: true, 
        message: 'Join request submitted. Awaiting class representative approval.',
        requestId: joinRequest.id
      };
    } catch (error) {
      console.error('Error creating join request:', error);
      return { success: false, message: 'Failed to submit join request' };
    }
  }

  /**
   * Get pending student requests (for class reps)
   */
  async getPendingStudentRequests(classRepId: string): Promise<Array<{
    id: string;
    unitId: string;
    email: string;
    fullName: string;
    studentId: string;
    message: string;
    submittedAt: Date;
    unitName: string;
    unitCode: string;
  }>> {
    try {
      // Get units where user is class rep
      const { data: units } = await supabase
        .from('unit_enrollments')
        .select('unit_id')
        .eq('user_id', classRepId)
        .eq('role', 'lecturer');

      if (!units || units.length === 0) {
        return [];
      }

      const unitIds = units.map((u: any) => u.unit_id);

      // Get pending requests for these units
      const { data: requests, error } = await supabase
        .from('student_join_requests')
        .select(`
          id,
          unit_id,
          email,
          full_name,
          student_id,
          message,
          created_at,
          units!inner (
            name,
            code
          )
        `)
        .in('unit_id', unitIds)
        .eq('status', 'pending')
        .order('created_at', { ascending: false });

      if (error) {
        throw new Error('Failed to fetch pending requests');
      }

      return requests?.map((req: any) => ({
        id: req.id,
        unitId: req.unit_id,
        email: req.email,
        fullName: req.full_name,
        studentId: req.student_id,
        message: req.message,
        submittedAt: new Date(req.created_at),
        unitName: req.units?.name || '',
        unitCode: req.units?.code || ''
      })) || [];
    } catch (error) {
      console.error('Error getting pending student requests:', error);
      return [];
    }
  }

  /**
   * Approve/Reject Student Request (Class Rep)
   */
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

      if (fetchError || !request) {
        return { success: false, message: 'Join request not found' };
      }

      // Verify class rep permission
      const hasPermission = await this.verifyClassRepPermission(classRepId, request.unit_id);
      if (!hasPermission) {
        return { success: false, message: 'No permission to process this request' };
      }

      if (action === 'approve') {
        // Generate temporary password
        const temporaryPassword = this.generateTemporaryPassword();

        // Create user account
        const { data: authUser, error: authError } = await supabase.auth.admin.createUser({
          email: request.email,
          password: temporaryPassword,
          email_confirm: true,
          user_metadata: {
            full_name: request.full_name,
            role: 'student',
            student_id: request.student_id,
            unit_id: request.unit_id
          }
        });

        if (authError) {
          return { success: false, message: 'Failed to create student account' };
        }

        // Create user record
        const { error: userError } = await supabase
          .from('users')
          .insert({
            id: authUser.user.id,
            email: request.email,
            fullName: request.full_name,
            studentId: request.studentId,
            role: 'student',
            isActive: true,
            verification_status: 'verified',
            verification_type: 'student_approved'
          });

        if (userError) {
          return { success: false, message: 'Failed to create user record' };
        }

        // Enroll in unit
        await supabase
          .from('unit_enrollments')
          .insert({
            user_id: authUser.user.id,
            unit_id: request.unit_id,
            role: 'student',
            joined_at: new Date().toISOString()
          });

        // Get unit name for credentials
        const { data: unit } = await supabase
          .from('units')
          .select('name')
          .eq('id', request.unit_id)
          .single();

        // Update join request
        await supabase
          .from('student_join_requests')
          .update({
            status: 'approved',
            processed_at: new Date().toISOString(),
            processed_by: classRepId
          })
          .eq('id', requestId);

        // Send login credentials to student
        await this.sendStudentApprovalEmail(request.email, temporaryPassword, unit?.name || '');

        return { 
          success: true, 
          message: 'Student approved and account created',
          credentials: {
            email: request.email,
            temporaryPassword,
            role: 'student',
            unitName: unit?.name
          }
        };
      } else {
        // Reject request
        await supabase
          .from('student_join_requests')
          .update({
            status: 'rejected',
            processed_at: new Date().toISOString(),
            processed_by: classRepId,
            rejection_reason: reason || 'Request rejected'
          })
          .eq('id', requestId);

        return { success: true, message: 'Student join request rejected' };
      }
    } catch (error) {
      console.error('Error processing student request:', error);
      return { success: false, message: 'Processing failed' };
    }
  }

  /**
   * Process Invitation Link Join
   */
  async processInvitationJoin(
    token: string,
    email: string,
    fullName: string,
    studentId: string
  ): Promise<{ success: boolean; message: string; credentials?: GeneratedCredentials }> {
    try {
      // Validate invitation token
      const { data: invitation, error: inviteError } = await supabase
        .from('invitation_links')
        .select('*')
        .eq('token', token)
        .eq('is_active', true)
        .single();

      if (inviteError || !invitation) {
        return { success: false, message: 'Invalid or expired invitation link' };
      }

      // Check if expired
      if (new Date() > new Date(invitation.expires_at)) {
        return { success: false, message: 'Invitation link has expired' };
      }

      // Check if max uses reached
      if (invitation.used_count >= invitation.max_uses) {
        return { success: false, message: 'Invitation link has reached maximum uses' };
      }

      // Get unit information
      const { data: unit } = await supabase
        .from('units')
        .select('name')
        .eq('id', invitation.unit_id)
        .single();

      // Generate temporary password
      const temporaryPassword = this.generateTemporaryPassword();

      // Create user account
      const { data: authUser, error: authError } = await supabase.auth.admin.createUser({
        email,
        password: temporaryPassword,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
          role: 'student',
          student_id: studentId,
          unit_id: invitation.unit_id,
          invitation_token: token
        }
      });

      if (authError) {
        return { success: false, message: 'Failed to create account' };
      }

      // Create user record
      await supabase
        .from('users')
        .insert({
          id: authUser.user.id,
          email,
          fullName,
          studentId,
          role: 'student',
          isActive: true,
          verification_status: 'verified',
          verification_type: 'student_invitation'
        });

      // Enroll in unit
      await supabase
        .from('unit_enrollments')
        .insert({
          user_id: authUser.user.id,
          unit_id: invitation.unit_id,
          role: 'student',
          joined_at: new Date().toISOString()
        });

      // Update invitation usage
      await supabase
        .from('invitation_links')
        .update({
          used_count: invitation.used_count + 1
        })
        .eq('id', invitation.id);

      return { 
        success: true, 
        message: 'Account created successfully',
        credentials: {
          email,
          temporaryPassword,
          role: 'student',
          unitName: unit?.name
        }
      };
    } catch (error) {
      console.error('Error processing invitation join:', error);
      return { success: false, message: 'Failed to process invitation' };
    }
  }

  /**
   * Change Student Password
   */
  async changeStudentPassword(
    userId: string,
    currentPassword: string,
    newPassword: string
  ): Promise<{ success: boolean; message: string }> {
    try {
      // Verify current password
      const { data: user, error: verifyError } = await supabase.rpc('verify_user_password', {
        user_id: userId,
        password: currentPassword
      });

      if (verifyError || !user) {
        return { success: false, message: 'Current password is incorrect' };
      }

      // Update password
      const { error: updateError } = await supabase.auth.admin.updateUserById(
        userId,
        { password: newPassword }
      );

      if (updateError) {
        return { success: false, message: 'Failed to update password' };
      }

      return { success: true, message: 'Password changed successfully' };
    } catch (error) {
      console.error('Error changing password:', error);
      return { success: false, message: 'Password change failed' };
    }
  }

  // Private helper methods
  private extractDomain(email: string): string {
    const atIndex = email.lastIndexOf('@');
    return atIndex === -1 ? '' : email.substring(atIndex + 1).toLowerCase();
  }

  private generateTemporaryPassword(): string {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789!@#$%^&*';
    let password = '';
    for (let i = 0; i < this.TEMP_PASSWORD_LENGTH; i++) {
      password += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return password;
  }

  private generateInvitationToken(): string {
    return crypto.randomUUID() + Date.now().toString(36);
  }

  private async verifyClassRepPermission(classRepId: string, unitId: string): Promise<boolean> {
    try {
      const { data } = await supabase
        .from('unit_enrollments')
        .select('id')
        .eq('user_id', classRepId)
        .eq('unit_id', unitId)
        .eq('role', 'lecturer')
        .single();

      return !!data;
    } catch {
      return false;
    }
  }

  private async sendClassRepApprovalEmail(email: string): Promise<void> {
    // Integrate with your email service (SendGrid, Mailgun, etc.)
    console.log(`Class rep approval email sent to: ${email}`);
    // Email should contain:
    // - Congratulations message
    // - Login instructions
    // - Link to set password
  }

  private async sendStudentApprovalEmail(
    email: string, 
    password: string, 
    unitName: string
  ): Promise<void> {
    console.log(`Student approval email sent to: ${email}`);
    // Email should contain:
    // - Welcome message
    // - Temporary password
    // - Unit information
    // - Instructions to change password
  }

  private async notifyClassRepsOfJoinRequest(unitId: string, requestId: string): Promise<void> {
    // Get all class reps for the unit and send notifications
    console.log(`Notified class reps of unit ${unitId} about join request ${requestId}`);
  }
}

export const enhancedAuthService = new EnhancedAuthService();
