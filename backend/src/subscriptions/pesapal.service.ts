import { BadRequestException, Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosInstance } from 'axios';
import { BillingPeriod, getPlanPrice, PlanId } from './subscription.constants';

interface PesapalToken {
  token: string;
  expiresAt: number;
}

interface SubmitOrderInput {
  merchantReference: string;
  planId: PlanId;
  billingPeriod: BillingPeriod;
  userEmail?: string | null;
  userPhone?: string | null;
}

@Injectable()
export class PesapalService {
  private readonly logger = new Logger(PesapalService.name);
  private readonly client: AxiosInstance;
  private tokenCache: PesapalToken | null = null;
  private ipnIdCache: string | null = null;

  constructor(private readonly config: ConfigService) {
    this.client = axios.create({
      baseURL: this.getBaseUrl(),
      timeout: 20000,
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    });
  }

  private getBaseUrl(): string {
    const env = (this.config.get<string>('PESAPAL_ENV') || 'sandbox').toLowerCase();
    const url = env === 'live' || env === 'production'
      ? 'https://pay.pesapal.com/v3/api'
      : 'https://cybqa.pesapal.com/pesapalv3/api';
    this.logger.log(`Pesapal env=${env} baseUrl=${url}`);
    return url;
  }

  private getCurrency(): string {
    return this.config.get<string>('PESAPAL_CURRENCY') || 'KES';
  }

  private requireConfig(key: string): string {
    const value = this.config.get<string>(key);
    if (!value) throw new InternalServerErrorException(`${key} is not configured`);
    return value;
  }

  async requestToken(): Promise<string> {
    if (this.tokenCache && this.tokenCache.expiresAt > Date.now() + 60_000) {
      return this.tokenCache.token;
    }

    const consumer_key = this.requireConfig('PESAPAL_CONSUMER_KEY');
    const consumer_secret = this.requireConfig('PESAPAL_CONSUMER_SECRET');
    const res = await this.client.post('/Auth/RequestToken', { consumer_key, consumer_secret });
    const data = res.data;

    if (!data?.token) {
      this.logger.error(`Pesapal token response: status=${res.status} data=${JSON.stringify(data)}`);
      throw new InternalServerErrorException(`Pesapal did not return an auth token: ${data?.message || data?.error || 'unknown'}`);
    }

    const expiryMinutes = Number(data.expiryDate ? 4 : data.expires_in || 4);
    this.tokenCache = {
      token: data.token,
      expiresAt: Date.now() + Math.max(1, expiryMinutes) * 60_000,
    };
    return data.token;
  }

  private async authedHeaders() {
    const token = await this.requestToken();
    return { Authorization: `Bearer ${token}` };
  }

  async registerIpn(): Promise<string> {
    if (this.ipnIdCache) return this.ipnIdCache;

    const configuredIpnId = this.config.get<string>('PESAPAL_IPN_ID');
    if (configuredIpnId) {
      this.ipnIdCache = configuredIpnId;
      return configuredIpnId;
    }

    const url = this.config.get<string>('PESAPAL_IPN_URL') || this.config.get<string>('PESAPAL_CALLBACK_URL');
    if (!url) {
      throw new InternalServerErrorException('Either PESAPAL_IPN_URL or PESAPAL_CALLBACK_URL must be configured for IPN registration');
    }
    this.logger.log(`Registering IPN at ${url}`);

    const { data } = await this.client.post(
      '/URLSetup/RegisterIPN',
      { url, ipn_notification_type: 'POST' },
      { headers: await this.authedHeaders() },
    );

    const ipnId = data?.ipn_id || data?.ipnId;
    if (!ipnId) {
      this.logger.error('Pesapal IPN registration response did not include ipn_id', data);
      throw new InternalServerErrorException('Pesapal IPN registration failed');
    }

    this.ipnIdCache = ipnId;
    return ipnId;
  }

  async submitOrder(input: SubmitOrderInput) {
    const amount = getPlanPrice(input.planId, input.billingPeriod);
    if (amount <= 0) throw new BadRequestException('Free plan does not require payment');

    const notificationId = await this.registerIpn();
    const callbackUrl = this.requireConfig('PESAPAL_CALLBACK_URL');
    const description = `Semestra ${input.planId.toUpperCase()} ${input.billingPeriod} subscription`;

    const payload: Record<string, any> = {
      id: input.merchantReference,
      currency: this.getCurrency(),
      amount,
      description,
      callback_url: callbackUrl,
      billing_address: {
        email_address: input.userEmail || undefined,
        phone_number: input.userPhone || undefined,
        country_code: 'KE',
      },
    };

    if (notificationId) payload.notification_id = notificationId;

    const { data } = await this.client.post('/Transactions/SubmitOrderRequest', payload, {
      headers: await this.authedHeaders(),
    });

    if (!data?.order_tracking_id || !data?.redirect_url) {
      this.logger.error('Pesapal order response missing redirect URL or tracking ID', data);
      throw new InternalServerErrorException('Pesapal order creation failed');
    }

    return {
      orderTrackingId: data.order_tracking_id,
      merchantReference: data.merchant_reference || input.merchantReference,
      redirectUrl: data.redirect_url,
      raw: data,
    };
  }

  async getTransactionStatus(orderTrackingId: string) {
    const { data } = await this.client.get('/Transactions/GetTransactionStatus', {
      headers: await this.authedHeaders(),
      params: { orderTrackingId },
    });
    return data;
  }

  isCompletedStatus(status: string | undefined): boolean {
    const normalized = (status || '').toUpperCase();
    return normalized === 'COMPLETED' || normalized === 'SUCCESS' || normalized === 'PAID';
  }
}
