import { supabase } from './supabase-client';

interface VerificationRequest {
  userId: string;
  email: string;
  verificationType: 'lecturer' | 'student_domain';
  additionalInfo?: {
    department?: string;
    employeeId?: string;
    institutionEmail?: string;
    studentId?: string;
  };
}

interface VerificationStatus {
  isVerified: boolean;
  verificationType: 'lecturer' | 'student_domain' | 'none';
  verifiedAt?: Date;
  badge?: string;
  domain?: string;
  institution?: string;
}

interface VerificationBadge {
  type: 'lecturer_verified' | 'student_verified' | 'domain_verified';
  title: string;
  description: string;
  color: string;
  icon: string;
}

export class UserVerificationService {
  private readonly INSTITUTION_DOMAINS = [
    'university.edu',
    'college.edu', 
    'school.edu',
    'ac.uk',
    'edu.au',
    'edu.ca'
  ];

  private readonly VERIFICATION_BADGES: Record<string, VerificationBadge> = {
    lecturer_verified: {
      type: 'lecturer_verified',
      title: 'Verified Lecturer',
      description: 'This user has been verified as a lecturer',
      color: '#10b981',
      icon: 'checkmark.shield.fill'
    },
    student_verified: {
      type: 'student_verified', 
      title: 'Verified Student',
      description: 'This user has a verified academic email',
      color: '#3b82f6',
      icon: 'graduationcap.fill'
    },
    domain_verified: {
      type: 'domain_verified',
      title: 'Academic Domain',
      description: 'Verified educational institution email',
      color: '#8b5cf6',
      icon: 'building.2.fill'
    }
  };

  /**
   * Submit verification request
   */
  async submitVerificationRequest(request: VerificationRequest): Promise<{ success: boolean; message: string }> {
    try {
      // Validate email format
      if (!this.isValidEmail(request.email)) {
        return { success: false, message: 'Invalid email format' };
      }

      // Check if user already has a pending request
      const { data: existingRequest } = await supabase
        .from('verification_requests')
        .select('id, status')
        .eq('user_id', request.userId)
        .eq('status', 'pending')
        .single();

      if (existingRequest) {
        return { success: false, message: 'You already have a pending verification request' };
      }

      // Create verification request
      const { error } = await supabase
        .from('verification_requests')
        .insert({
          user_id: request.userId,
          email: request.email.toLowerCase(),
          verification_type: request.verificationType,
          additional_info: request.additionalInfo || {},
          status: 'pending',
          submitted_at: new Date().toISOString()
        });

      if (error) {
        return { success: false, message: 'Failed to submit verification request' };
      }

      // Send verification email (this would integrate with an email service)
      await this.sendVerificationEmail(request.email, request.verificationType);

      return { 
        success: true, 
        message: 'Verification request submitted successfully. Please check your email.' 
      };
    } catch (error) {
      console.error('Error submitting verification request:', error);
      return { success: false, message: 'Internal server error' };
    }
  }

  /**
   * Get user verification status
   */
  async getVerificationStatus(userId: string): Promise<VerificationStatus> {
    try {
      const { data: user, error: userError } = await supabase
        .from('users')
        .select('email, verification_status, verification_type, verified_at, badge, domain, institution')
        .eq('id', userId)
        .single();

      if (userError || !user) {
        return { isVerified: false, verificationType: 'none' };
      }

      return {
        isVerified: user.verification_status === 'verified',
        verificationType: user.verification_type || 'none',
        verifiedAt: user.verified_at ? new Date(user.verified_at) : undefined,
        badge: user.badge || undefined,
        domain: user.domain || undefined,
        institution: user.institution || undefined
      };
    } catch (error) {
      console.error('Error getting verification status:', error);
      return { isVerified: false, verificationType: 'none' };
    }
  }

  /**
   * Verify user email domain
   */
  async verifyEmailDomain(userId: string, email: string): Promise<{ success: boolean; domain?: string }> {
    try {
      const domain = this.extractDomain(email);
      
      if (!this.isAcademicDomain(domain)) {
        return { success: false };
      }

      // Update user verification status
      const { error } = await supabase
        .from('users')
        .update({
          verification_status: 'verified',
          verification_type: 'student_domain',
          verified_at: new Date().toISOString(),
          domain: domain,
          badge: 'student_verified'
        })
        .eq('id', userId);

      if (error) {
        return { success: false };
      }

      // Update any pending verification requests
      await supabase
        .from('verification_requests')
        .update({
          status: 'approved',
          processed_at: new Date().toISOString()
        })
        .eq('user_id', userId)
        .eq('status', 'pending');

      return { success: true, domain };
    } catch (error) {
      console.error('Error verifying email domain:', error);
      return { success: false };
    }
  }

  /**
   * Verify lecturer credentials
   */
  async verifyLecturer(userId: string, verificationData: {
    institutionEmail: string;
    employeeId?: string;
    department?: string;
  }): Promise<{ success: boolean; message: string }> {
    try {
      // Validate institution email
      if (!this.isAcademicDomain(this.extractDomain(verificationData.institutionEmail))) {
        return { success: false, message: 'Invalid institutional email domain' };
      }

      // In a real implementation, this would verify against institutional databases
      // For now, we'll simulate the verification process
      
      const { error } = await supabase
        .from('users')
        .update({
          verification_status: 'verified',
          verification_type: 'lecturer',
          verified_at: new Date().toISOString(),
          domain: this.extractDomain(verificationData.institutionEmail),
          badge: 'lecturer_verified',
          metadata: {
            institution_email: verificationData.institutionEmail,
            employee_id: verificationData.employeeId,
            department: verificationData.department
          }
        })
        .eq('id', userId);

      if (error) {
        return { success: false, message: 'Failed to update verification status' };
      }

      // Update verification request status
      await supabase
        .from('verification_requests')
        .update({
          status: 'approved',
          processed_at: new Date().toISOString()
        })
        .eq('user_id', userId)
        .eq('status', 'pending');

      return { success: true, message: 'Lecturer verification successful' };
    } catch (error) {
      console.error('Error verifying lecturer:', error);
      return { success: false, message: 'Internal server error' };
    }
  }

  /**
   * Get verification badge information
   */
  getVerificationBadge(badgeType: string): VerificationBadge | null {
    return this.VERIFICATION_BADGES[badgeType] || null;
  }

  /**
   * Check if email is from academic domain
   */
  isAcademicDomain(domain: string): boolean {
    return this.INSTITUTION_DOMAINS.some(institutionDomain => 
      domain.endsWith(institutionDomain)
    );
  }

  /**
   * Extract domain from email
   */
  extractDomain(email: string): string {
    const atIndex = email.lastIndexOf('@');
    if (atIndex === -1) return '';
    return email.substring(atIndex + 1).toLowerCase();
  }

  /**
   * Validate email format
   */
  isValidEmail(email: string): boolean {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

  /**
   * Get pending verification requests (admin function)
   */
  async getPendingRequests(): Promise<Array<{
    id: string;
    userId: string;
    email: string;
    verificationType: string;
    submittedAt: Date;
    additionalInfo: Record<string, any>;
  }>> {
    try {
      const { data: requests, error } = await supabase
        .from('verification_requests')
        .select('*')
        .eq('status', 'pending')
        .order('submitted_at', { ascending: false });

      if (error) {
        throw new Error('Failed to fetch pending requests');
      }

      return requests?.map((req: any) => ({
        id: req.id,
        userId: req.user_id,
        email: req.email,
        verificationType: req.verification_type,
        submittedAt: new Date(req.submitted_at),
        additionalInfo: req.additional_info || {}
      })) || [];
    } catch (error) {
      console.error('Error getting pending requests:', error);
      return [];
    }
  }

  /**
   * Process verification request (admin function)
   */
  async processVerificationRequest(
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
        // Approve the request
        if (request.verification_type === 'lecturer') {
          const result = await this.verifyLecturer(request.user_id, {
            institutionEmail: request.email,
            ...request.additional_info
          });
          return result;
        } else {
          const result = await this.verifyEmailDomain(request.user_id, request.email);
          if (result.success) {
            return { success: true, message: 'Verification approved successfully' };
          } else {
            return { success: false, message: 'Failed to approve verification' };
          }
        }
      } else {
        // Reject the request
        const { error: updateError } = await supabase
          .from('verification_requests')
          .update({
            status: 'rejected',
            processed_at: new Date().toISOString(),
            rejection_reason: reason || 'Request rejected'
          })
          .eq('id', requestId);

        if (updateError) {
          return { success: false, message: 'Failed to reject request' };
        }

        return { success: true, message: 'Verification request rejected' };
      }
    } catch (error) {
      console.error('Error processing verification request:', error);
      return { success: false, message: 'Internal server error' };
    }
  }

  /**
   * Send verification email (placeholder for email service integration)
   */
  private async sendVerificationEmail(email: string, verificationType: string): Promise<void> {
    // This would integrate with an email service like SendGrid, Mailgun, etc.
    console.log(`Sending ${verificationType} verification email to: ${email}`);
    
    // Example email content would include:
    // - Verification link with token
    // - Instructions for completing verification
    // - Support contact information
    
    // For now, we'll just log the action
    const verificationToken = this.generateVerificationToken();
    console.log(`Verification token for ${email}: ${verificationToken}`);
  }

  /**
   * Generate verification token
   */
  private generateVerificationToken(): string {
    return crypto.randomUUID();
  }

  /**
   * Get verification statistics (admin function)
   */
  async getVerificationStatistics(): Promise<{
    totalUsers: number;
    verifiedUsers: number;
    lecturerVerified: number;
    studentDomainVerified: number;
    pendingRequests: number;
    rejectedRequests: number;
  }> {
    try {
      const [
        { data: totalUsers },
        { data: verifiedUsers },
        { data: lecturerVerified },
        { data: studentDomainVerified },
        { data: pendingRequests },
        { data: rejectedRequests }
      ] = await Promise.all([
        supabase.from('users').select('id', { count: 'exact' }),
        supabase.from('users').select('id', { count: 'exact' }).eq('verification_status', 'verified'),
        supabase.from('users').select('id', { count: 'exact' }).eq('verification_type', 'lecturer'),
        supabase.from('users').select('id', { count: 'exact' }).eq('verification_type', 'student_domain'),
        supabase.from('verification_requests').select('id', { count: 'exact' }).eq('status', 'pending'),
        supabase.from('verification_requests').select('id', { count: 'exact' }).eq('status', 'rejected')
      ]);

      return {
        totalUsers: totalUsers?.length || 0,
        verifiedUsers: verifiedUsers?.length || 0,
        lecturerVerified: lecturerVerified?.length || 0,
        studentDomainVerified: studentDomainVerified?.length || 0,
        pendingRequests: pendingRequests?.length || 0,
        rejectedRequests: rejectedRequests?.length || 0
      };
    } catch (error) {
      console.error('Error getting verification statistics:', error);
      return {
        totalUsers: 0,
        verifiedUsers: 0,
        lecturerVerified: 0,
        studentDomainVerified: 0,
        pendingRequests: 0,
        rejectedRequests: 0
      };
    }
  }
}

export const userVerificationService = new UserVerificationService();
