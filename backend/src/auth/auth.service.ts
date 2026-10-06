import { HttpException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { Agent as HttpsAgent } from 'https';
import { lookup as dnsLookup } from 'dns';

/**
 * Outbound HTTPS agent that forces IPv4 DNS lookups. Node's default lookup
 * waits on the broken AAAA path of systemd-resolved here (~15s timeouts),
 * which made generate_link/Resend calls fail intermittently; family:4
 * resolves in single-digit ms. Also correct for the VPS (no IPv6 route).
 */
const ipv4Agent = new HttpsAgent({
  lookup: (hostname: string, options: unknown, callback: unknown) => {
    const opts =
      typeof options === 'object' && options
        ? { ...(options as Record<string, unknown>), family: 4 }
        : { family: 4 };
    (dnsLookup as any)(hostname, opts, callback as any);
  },
  keepAlive: true,
});

const FROM_ADDRESS = 'Semestra <noreply@semestra.co.ke>';
const DEFAULT_REDIRECT = 'semestra://auth/reset-password';
const WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const MAX_PER_WINDOW = 3; // requests per email per window
const LINK_TTL_HINT = '1 hour';

/**
 * Forgot-password delivery.
 *
 * GoTrue on our self-hosted stack has no SMTP, so we generate the recovery
 * link with the admin API and deliver it ourselves through Resend.
 * Responses are deliberately generic: they never reveal whether an account
 * exists for the given email.
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  private readonly supabaseUrl: string;
  private readonly serviceKey: string;
  private readonly resendKey?: string;
  /** email -> timestamps of recent forgot-password requests */
  private readonly recent = new Map<string, number[]>();

  constructor(config: ConfigService) {
    this.supabaseUrl = (config.get('SUPABASE_URL') || '').replace(/\/$/, '');
    this.serviceKey = config.get('SUPABASE_SERVICE_ROLE_KEY') || '';
    this.resendKey = config.get('RESEND_API_KEY');
  }

  async forgotPassword(
    email: string,
    redirectTo?: string,
  ): Promise<{ success: boolean; message: string }> {
    const normalized = email.trim().toLowerCase();
    this.assertNotRateLimited(normalized);

    if (!this.serviceKey || !this.supabaseUrl) {
      this.logger.error('SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not configured');
      throw new HttpException('Password reset is unavailable right now.', 503);
    }
    if (!this.resendKey) {
      this.logger.error('RESEND_API_KEY not configured');
      throw new HttpException('Password reset is unavailable right now.', 503);
    }

    const redirect = this.sanitizeRedirect(redirectTo);
    const actionLink = await this.generateRecoveryLink(normalized, redirect);

    if (actionLink) {
      // Delivery failure must NOT change the response (it would leak whether
      // the account exists) — log loudly instead.
      try {
        await this.sendResetEmail(normalized, actionLink);
        this.logger.log(`Reset email sent to ${normalized}`);
      } catch (err: any) {
        this.logger.error(
          `Resend delivery failed for ${normalized}: ${err?.message || err}`,
        );
      }
    }

    return {
      success: true,
      message: 'If an account exists for that email, a reset link is on its way.',
    };
  }

  /** Returns the recovery action link, or null when we must stay silent
   *  (unknown account or invalid redirect — both indistinguishable by design). */
  private async generateRecoveryLink(
    email: string,
    redirect: string,
  ): Promise<string | null> {
    try {
      const { data } = await axios.post(
        `${this.supabaseUrl}/auth/v1/admin/generate_link`,
        { type: 'recovery', email, redirect_to: redirect },
        {
          headers: {
            apikey: this.serviceKey,
            Authorization: `Bearer ${this.serviceKey}`,
            'Content-Type': 'application/json',
          },
          timeout: 10_000,
          httpsAgent: ipv4Agent,
        },
      );
      const link = data?.action_link as string | undefined;
      if (!link) {
        this.logger.error(`generate_link returned no action_link for ${email}`);
        return null;
      }
      return link;
    } catch (err: any) {
      const status = err?.response?.status;
      const providerMsg =
        err?.response?.data?.msg || err?.response?.data?.error_description || '';
      if (status === 404 || status === 400 || status === 422) {
        // No such account (or bad redirect) — stay silent, no enumeration.
        this.logger.log(
          `generate_link silent skip for ${email} (${status} ${providerMsg})`,
        );
        return null;
      }
      // Auth backend unreachable/other failure — surface as service error.
      throw err;
    }
  }

  private async sendResetEmail(to: string, actionLink: string): Promise<void> {
    const escapedLink = actionLink.replace(/&/g, '&amp;');
    const html = `<!doctype html>
<html>
  <body style="margin:0;padding:0;background:#000000;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
    <div style="background:#000000;padding:32px 16px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;margin:0 auto;background:#080808;border:1px solid rgba(16,185,129,0.18);border-radius:12px;">
        <tr>
          <td style="padding:32px 32px 8px;text-align:center;">
            <div style="font-size:22px;font-weight:300;letter-spacing:-0.5px;color:#ffffff;">Semestra<span style="color:#10b981;">.</span></div>
            <div style="width:36px;height:1px;background:#10b981;margin:12px auto;"></div>
          </td>
        </tr>
        <tr>
          <td style="padding:8px 32px 4px;text-align:center;">
            <div style="font-size:10px;font-weight:700;letter-spacing:1.5px;color:#10b981;">RESET PASSWORD</div>
          </td>
        </tr>
        <tr>
          <td style="padding:16px 32px 4px;">
            <h1 style="margin:0;font-size:19px;font-weight:800;color:#ffffff;text-align:center;">Set a new password</h1>
            <p style="margin:14px 0 0;font-size:13px;line-height:21px;color:#9ca3af;text-align:center;">
              Tap the button below to choose a new password for your Semestra account.
            </p>
          </td>
        </tr>
        <tr>
          <td style="padding:24px 32px 8px;text-align:center;">
            <a href="${escapedLink}" style="display:inline-block;background:#10b981;color:#04130d;font-size:13px;font-weight:800;letter-spacing:1px;text-decoration:none;padding:14px 28px;border-radius:6px;">
              RESET MY PASSWORD
            </a>
          </td>
        </tr>
        <tr>
          <td style="padding:8px 32px 4px;">
            <p style="margin:0;font-size:12px;line-height:19px;color:#6b7280;text-align:center;">
              This link expires in ${LINK_TTL_HINT}. If the button doesn't work, paste this link into your browser:
            </p>
            <p style="margin:10px 0 0;font-size:11px;word-break:break-all;text-align:center;">
              <a href="${escapedLink}" style="color:#10b981;">${actionLink}</a>
            </p>
          </td>
        </tr>
        <tr>
          <td style="padding:20px 32px 32px;">
            <p style="margin:0;font-size:11px;line-height:17px;color:#4b5563;text-align:center;">
              Didn't request this? You can safely ignore this email — your password stays unchanged.
            </p>
          </td>
        </tr>
      </table>
    </div>
  </body>
</html>`;

    const text = `Set a new password for your Semestra account.

Open this link (expires in ${LINK_TTL_HINT}):
${actionLink}

If you didn't request this, ignore this email — your password stays unchanged.`;

    try {
      await axios.post(
        'https://api.resend.com/emails',
        {
          from: FROM_ADDRESS,
          to: [to],
          subject: 'Reset your Semestra password',
          html,
          text,
        },
        {
          headers: { Authorization: `Bearer ${this.resendKey}` },
          timeout: 15_000,
          httpsAgent: ipv4Agent,
        },
      );
    } catch (err: any) {
      const detail =
        err?.response?.data
          ? JSON.stringify(err.response.data)
          : err?.message || String(err);
      throw new Error(`Resend send failed: ${detail}`);
    }
  }

  /** Only app/web schemes may be echoed back as redirect targets. */
  private sanitizeRedirect(redirectTo?: string): string {
    const candidate = (redirectTo || '').trim();
    if (/^(semestra:\/\/|https?:\/\/)/i.test(candidate)) return candidate;
    return DEFAULT_REDIRECT;
  }

  private assertNotRateLimited(email: string): void {
    const now = Date.now();
    const windowStart = now - WINDOW_MS;
    const hits = (this.recent.get(email) || []).filter((t) => t > windowStart);

    if (hits.length >= MAX_PER_WINDOW) {
      this.recent.set(email, hits);
      throw new HttpException(
        'Too many reset requests. Please wait a few minutes and try again.',
        429,
      );
    }

    hits.push(now);
    this.recent.set(email, hits);

    // Opportunistic cleanup so the map can't grow unbounded.
    if (this.recent.size > 5000) {
      for (const [key, times] of this.recent) {
        if (times.every((t) => t <= windowStart)) this.recent.delete(key);
      }
    }
  }
}
