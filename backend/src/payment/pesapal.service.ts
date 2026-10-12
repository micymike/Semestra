import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface PesapalOrder {
  orderTrackingId: string;
  merchantReference: string;
  redirectUrl: string;
}

export interface PesapalPaymentStatus {
  paymentMethod: string;
  amount: number;
  paymentStatus: 'COMPLETED' | 'PENDING' | 'FAILED' | 'INVALID' | 'REVERSED';
  confirmationCode: string;
  orderTrackingId: string;
  merchantReference: string;
}

export type PlanTier = 'free' | 'pro' | 'premium';

interface PlanConfig {
  tier: PlanTier;
  amount: number;
  description: string;
  durationMonths: number;
}

const PLANS: Record<string, PlanConfig> = {
  pro_monthly: { tier: 'pro', amount: 250, description: 'Semestra Pro — Monthly', durationMonths: 1 },
  pro_annual: { tier: 'pro', amount: 2500, description: 'Semestra Pro — Annual', durationMonths: 12 },
  premium_monthly: { tier: 'premium', amount: 500, description: 'Semestra Premium — Monthly', durationMonths: 1 },
  premium_annual: { tier: 'premium', amount: 5000, description: 'Semestra Premium — Annual', durationMonths: 12 },
};

@Injectable()
export class PesapalService {
  private readonly logger = new Logger(PesapalService.name);
  private readonly consumerKey: string;
  private readonly consumerSecret: string;
  private readonly baseUrl: string;
  private readonly callbackUrl: string;
  private readonly ipnUrl: string;
  private cachedToken: string | null = null;
  private tokenExpiry: Date | null = null;
  private ipnId: string | null = null;

  constructor(private readonly configService: ConfigService) {
    this.consumerKey = this.configService.get<string>('PESAPAL_CONSUMER_KEY', '');
    this.consumerSecret = this.configService.get<string>('PESAPAL_CONSUMER_SECRET', '');
    this.baseUrl = this.configService.get<string>('PESAPAL_BASE_URL', 'https://pay.pesapal.com/v3/api');
    this.callbackUrl = this.configService.get<string>('PESAPAL_CALLBACK_URL', 'https://api.semestra.co.ke/payment/pesapal/callback');
    this.ipnUrl = this.configService.get<string>('PESAPAL_IPN_URL', 'https://api.semestra.co.ke/payment/pesapal/ipn');
  }

  getPlan(planId: string): PlanConfig | null {
    return PLANS[planId] ?? null;
  }

  getAllPlans() {
    return Object.entries(PLANS).map(([id, config]) => ({ id, ...config }));
  }

  private async getAuthToken(): Promise<string> {
    if (this.cachedToken && this.tokenExpiry && new Date() < this.tokenExpiry) {
      return this.cachedToken;
    }

    const response = await fetch(`${this.baseUrl}/Auth/RequestToken`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({
        consumer_key: this.consumerKey,
        consumer_secret: this.consumerSecret,
      }),
    });

    if (!response.ok) {
      const text = await response.text();
      this.logger.error(`Pesapal auth failed: ${response.status} ${text}`);
      throw new Error(`Pesapal authentication failed`);
    }

    const data = await response.json();
    this.cachedToken = data.token;
    this.tokenExpiry = new Date(data.expiryDate);
    this.logger.log('Pesapal token acquired');
    return data.token;
  }

  private async ensureIpnId(): Promise<string> {
    if (this.ipnId) return this.ipnId;

    const token = await this.getAuthToken();
    const response = await fetch(`${this.baseUrl}/URLSetup/RegisterIPN`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({
        url: this.ipnUrl,
        ipn_notification_type: 'POST',
      }),
    });

    if (!response.ok) {
      const text = await response.text();
      this.logger.error(`Pesapal IPN registration failed: ${response.status} ${text}`);
      throw new Error('Failed to register IPN with Pesapal');
    }

    const data = await response.json();
    this.ipnId = data.ipn_id;
    this.logger.log(`Pesapal IPN registered: ${this.ipnId}`);
    return this.ipnId;
  }

  async initiatePayment(
    planId: string,
    user: { id: string; email: string; fullName?: string; phone?: string },
  ): Promise<PesapalOrder> {
    const plan = this.getPlan(planId);
    if (!plan) throw new Error(`Invalid plan: ${planId}`);

    const token = await this.getAuthToken();
    const ipnId = await this.ensureIpnId();
    const merchantReference = `sem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const body: any = {
      id: merchantReference,
      currency: 'KES',
      amount: plan.amount,
      description: plan.description,
      callback_url: this.callbackUrl,
      notification_id: ipnId,
      billing_address: {
        email_address: user.email,
        phone_number: user.phone ?? '',
        country_code: 'KE',
        first_name: user.fullName?.split(' ')[0] ?? 'Student',
        last_name: user.fullName?.split(' ').slice(1).join(' ') ?? '',
      },
    };

    const response = await fetch(`${this.baseUrl}/Transactions/SubmitOrderRequest`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const text = await response.text();
      this.logger.error(`Pesapal submit order failed: ${response.status} ${text}`);
      throw new Error(`Failed to create Pesapal order`);
    }

    const data = await response.json();
    this.logger.log(`Pesapal order created: ${data.order_tracking_id} for plan ${planId}`);

    return {
      orderTrackingId: data.order_tracking_id,
      merchantReference,
      redirectUrl: data.redirect_url,
    };
  }

  async getTransactionStatus(orderTrackingId: string): Promise<PesapalPaymentStatus> {
    const token = await this.getAuthToken();
    const response = await fetch(
      `${this.baseUrl}/Transactions/GetTransactionStatus?orderTrackingId=${orderTrackingId}`,
      {
        method: 'GET',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Accept': 'application/json',
        },
      },
    );

    if (!response.ok) {
      const text = await response.text();
      this.logger.error(`Pesapal status check failed: ${response.status} ${text}`);
      throw new Error('Failed to check transaction status');
    }

    const data = await response.json();
    return {
      paymentMethod: data.payment_method,
      amount: data.amount,
      paymentStatus: data.payment_status_description?.toUpperCase() ?? 'INVALID',
      confirmationCode: data.confirmation_code,
      orderTrackingId: data.order_tracking_id ?? orderTrackingId,
      merchantReference: data.merchant_reference,
    };
  }

  parseIpnCallback(body: any): { orderTrackingId: string; orderMerchantReference: string; orderNotificationType: string } {
    const orderTrackingId = body?.OrderTrackingId ?? body?.order_tracking_id;
    const orderMerchantReference = body?.OrderMerchantReference ?? body?.order_merchant_reference;
    const orderNotificationType = body?.OrderNotificationType ?? body?.order_notification_type;

    if (!orderTrackingId) {
      throw new Error('Invalid IPN callback: missing orderTrackingId');
    }

    return { orderTrackingId, orderMerchantReference, orderNotificationType };
  }
}