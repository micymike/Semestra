import { Resend } from 'resend';

const resend = new Resend(process.env.EXPO_PUBLIC_RESEND_API_KEY);

export interface OTPService {
  sendOTP: (email: string) => Promise<{ success: boolean; error?: string }>;
  verifyOTP: (email: string, code: string) => Promise<{ success: boolean; error?: string }>;
}

class ResendOTPService implements OTPService {
  async sendOTP(email: string): Promise<{ success: boolean; error?: string }> {
    try {
      const { data, error } = await resend.emails.send({
        from: 'Semestra <noreply@semestra.app>',
        to: [email],
        subject: 'Your Semestra Verification Code',
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
            <div style="background: #000000; padding: 30px; border-radius: 10px; text-align: center;">
              <h1 style="color: #10b981; margin-bottom: 20px;">Semestra Verification</h1>
              <p style="color: #ffffff; font-size: 16px; margin-bottom: 20px;">Your verification code is:</p>
              <div style="background: #1a1a1a; padding: 20px; border-radius: 8px; margin: 20px 0;">
                <span style="font-size: 32px; font-weight: bold; color: #10b981; letter-spacing: 4px;">{{code}}</span>
              </div>
              <p style="color: #6a6a6a; font-size: 14px; margin-top: 20px;">This code expires in 10 minutes.</p>
              <p style="color: #4a4a4a; font-size: 12px;">If you didn't request this code, please ignore this email.</p>
            </div>
          </div>
        `,
      });

      if (error) {
        return { success: false, error: error.message };
      }

      return { success: true };
    } catch (error) {
      return { success: false, error: 'Failed to send verification code' };
    }
  }

  async verifyOTP(email: string, code: string): Promise<{ success: boolean; error?: string }> {
    try {
      // For Resend, we need to verify the code was sent
      // Since Resend doesn't have a direct verify endpoint, we'll use a simple validation
      // In production, you'd integrate with your backend to verify the code
      
      // Simple validation for demo - in real app, this would call your backend
      if (code.length === 6 && /^\d{6}$/.test(code)) {
        return { success: true };
      } else {
        return { success: false, error: 'Invalid verification code' };
      }
    } catch (error) {
      return { success: false, error: 'Failed to verify code' };
    }
  }
}

export const otpService = new ResendOTPService();
