import { Injectable, Logger, BadRequestException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SupabaseService } from '../supabase/supabase.service';

export type PlanTier = 'free' | 'pro' | 'premium';

export interface EntitlementRecord {
  user_id: string;
  tier: PlanTier;
  entitlement_id: string | null;
  product_identifier: string | null;
  expiration_date: string | null;
  is_active: boolean;
  last_synced_at: string;
}

export interface UsageCounterRecord {
  counter_type: string;
  period: string;
  period_key: string;
  count: number;
}

interface RevenueCatCustomerInfo {
  entitlements: {
    active: Record<string, {
      productIdentifier: string;
      expirationDate: string | null;
      isActive: boolean;
    }>;
  };
}

const ENTITLEMENT_PRO = 'semestra_pro';
const ENTITLEMENT_PREMIUM = 'semestra_premium';

const COUNTER_TYPES = [
  'ai_messages',
  'flashcard_decks',
  'vault_queries',
  'note_summaries',
  'image_attachments',
  'mock_exams',
  'deep_thinking',
  'guided_learning',
  'podcast_episodes',
] as const;

@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);
  private readonly revenuecatApiKey: string;
  private readonly revenuecatBaseUrl = 'https://api.revenuecat.com/v1';

  constructor(
    private readonly supabase: SupabaseService,
    private readonly configService: ConfigService,
  ) {
    this.revenuecatApiKey = this.configService.get<string>('REVENUECAT_SECRET_API_KEY', '');
  }

  async getEntitlements(userId: string): Promise<EntitlementRecord | null> {
    const client = this.supabase.getClient();
    const { data, error } = await client
      .from('user_entitlements')
      .select('*')
      .eq('user_id', userId)
      .single();

    if (error) {
      if (error.code === 'PGRST116') return null;
      this.logger.error(`Failed to get entitlements for ${userId}`, error);
      throw error;
    }

    return data as EntitlementRecord;
  }

  async syncEntitlementsFromRevenueCat(userId: string): Promise<EntitlementRecord> {
    const customerInfo = await this.fetchRevenueCatCustomer(userId);
    const tier = this.determineTier(customerInfo);
    const entitlementId = tier === 'premium' ? ENTITLEMENT_PREMIUM : tier === 'pro' ? ENTITLEMENT_PRO : null;
    const activeEntitlement = entitlementId ? customerInfo.entitlements.active[entitlementId] : null;

    const record: Omit<EntitlementRecord, 'user_id'> & { user_id: string } = {
      user_id: userId,
      tier,
      entitlement_id: entitlementId,
      product_identifier: activeEntitlement?.productIdentifier ?? null,
      expiration_date: activeEntitlement?.expirationDate ?? null,
      is_active: tier !== 'free',
      last_synced_at: new Date().toISOString(),
    };

    const client = this.supabase.getClient();
    const { data, error } = await client
      .from('user_entitlements')
      .upsert(record, { onConflict: 'user_id' })
      .select('*')
      .single();

    if (error) {
      this.logger.error(`Failed to upsert entitlements for ${userId}`, error);
      throw error;
    }

    return data as EntitlementRecord;
  }

  async verifyPurchase(userId: string, productIdentifier: string): Promise<{ verified: boolean; tier: PlanTier }> {
    const entitlement = await this.syncEntitlementsFromRevenueCat(userId);

    const client = this.supabase.getClient();
    const { data: products } = await client
      .from('user_entitlements')
      .select('product_identifier')
      .eq('user_id', userId)
      .single();

    const verified = products?.product_identifier === productIdentifier && entitlement.is_active;

    return { verified, tier: entitlement.tier };
  }

  async handleGooglePlayWebhook(event: any): Promise<void> {
    this.logger.log(`Processing Google Play webhook: ${event?.type ?? 'unknown'}`);

    if (!event?.event || !event?.event?.app_user_id) {
      this.logger.warn('Webhook missing required fields');
      throw new BadRequestException('Invalid webhook payload');
    }

    const userId = event.event.app_user_id;
    await this.syncEntitlementsFromRevenueCat(userId);
    this.logger.log(`Synced entitlements for user ${userId} from webhook`);
  }

  async getUsageCounters(userId: string): Promise<UsageCounterRecord[]> {
    const client = this.supabase.getClient();
    const { data, error } = await client
      .from('usage_counters')
      .select('counter_type, period, period_key, count')
      .eq('user_id', userId);

    if (error) {
      this.logger.error(`Failed to get usage counters for ${userId}`, error);
      throw error;
    }

    return (data ?? []) as UsageCounterRecord[];
  }

  async incrementUsage(
    userId: string,
    counterType: string,
  ): Promise<{ count: number; period_key: string }> {
    if (!COUNTER_TYPES.includes(counterType as any)) {
      throw new BadRequestException(`Invalid counter type: ${counterType}`);
    }

    const { period, periodKey } = this.getPeriodInfo(counterType);
    const client = this.supabase.getClient();

    const { data: existing, error: selectError } = await client
      .from('usage_counters')
      .select('id, count')
      .eq('user_id', userId)
      .eq('counter_type', counterType)
      .eq('period_key', periodKey)
      .single();

    if (selectError && selectError.code !== 'PGRST116') {
      this.logger.error(`Failed to query counter for ${userId}/${counterType}`, selectError);
      throw selectError;
    }

    if (existing) {
      const newCount = (existing.count ?? 0) + 1;
      const { error: updateError } = await client
        .from('usage_counters')
        .update({ count: newCount, updated_at: new Date().toISOString() })
        .eq('id', existing.id);

      if (updateError) throw updateError;
      return { count: newCount, period_key: periodKey };
    }

    const { error: insertError } = await client
      .from('usage_counters')
      .insert({
        user_id: userId,
        counter_type: counterType,
        period,
        period_key: periodKey,
        count: 1,
      });

    if (insertError) throw insertError;
    return { count: 1, period_key: periodKey };
  }

  async checkUsageLimit(
    userId: string,
    counterType: string,
    limit: number,
  ): Promise<{ allowed: boolean; current: number; limit: number }> {
    if (!COUNTER_TYPES.includes(counterType as any)) {
      throw new BadRequestException(`Invalid counter type: ${counterType}`);
    }

    const { periodKey } = this.getPeriodInfo(counterType);
    const client = this.supabase.getClient();

    const { data, error } = await client
      .from('usage_counters')
      .select('count')
      .eq('user_id', userId)
      .eq('counter_type', counterType)
      .eq('period_key', periodKey)
      .single();

    if (error && error.code !== 'PGRST116') {
      this.logger.error(`Failed to check usage limit for ${userId}/${counterType}`, error);
      throw error;
    }

    const current = data?.count ?? 0;
    return { allowed: current < limit, current, limit };
  }

  private async fetchRevenueCatCustomer(userId: string): Promise<RevenueCatCustomerInfo> {
    if (!this.revenuecatApiKey) {
      this.logger.warn('REVENUECAT_SECRET_API_KEY not configured — returning free tier');
      return { entitlements: { active: {} } };
    }

    const response = await fetch(`${this.revenuecatBaseUrl}/subscribers/${userId}`, {
      headers: {
        'Authorization': `Bearer ${this.revenuecatApiKey}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      this.logger.error(`RevenueCat API returned ${response.status} for user ${userId}`);
      return { entitlements: { active: {} } };
    }

    const body = await response.json();
    return {
      entitlements: {
        active: body?.subscriber?.entitlements?.active ?? {},
      },
    };
  }

  private determineTier(customerInfo: RevenueCatCustomerInfo): PlanTier {
    const active = customerInfo.entitlements.active;
    if (active[ENTITLEMENT_PREMIUM]) return 'premium';
    if (active[ENTITLEMENT_PRO]) return 'pro';
    return 'free';
  }

  private getPeriodInfo(counterType: string): { period: string; periodKey: string } {
    const monthlyTypes = ['flashcard_decks', 'mock_exams', 'podcast_episodes'];
    const now = new Date();

    if (monthlyTypes.includes(counterType)) {
      const periodKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      return { period: 'monthly', periodKey };
    }

    const periodKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    return { period: 'daily', periodKey };
  }
}