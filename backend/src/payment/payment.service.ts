import { Injectable, Logger, BadRequestException } from '@nestjs/common';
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

  constructor(private readonly supabase: SupabaseService) {}

  // ── Payments kill switch (system_settings.payments_enabled) ──────────────

  private paymentsCache: { value: boolean; at: number } | null = null;
  private static readonly PAYMENTS_CACHE_TTL_MS = 30_000;

  /** Read the payments kill switch. Fails CLOSED — an unreadable setting means payments are off. */
  async paymentsEnabled(): Promise<boolean> {
    if (this.paymentsCache && Date.now() - this.paymentsCache.at < PaymentService.PAYMENTS_CACHE_TTL_MS) {
      return this.paymentsCache.value;
    }

    let value = false;
    try {
      const { data, error } = await this.supabase.getClient()
        .from('system_settings')
        .select('value')
        .eq('key', 'payments_enabled')
        .single();

      value = !error && data?.value === true;
    } catch (error) {
      this.logger.error('Failed to read payments_enabled setting — failing closed', error);
      value = false;
    }

    this.paymentsCache = { value, at: Date.now() };
    return value;
  }

  async setPaymentsEnabled(enabled: boolean): Promise<void> {
    const { error } = await this.supabase.getClient()
      .from('system_settings')
      .upsert(
        { key: 'payments_enabled', value: enabled, updated_at: new Date().toISOString() },
        { onConflict: 'key' },
      );

    if (error) {
      this.logger.error('Failed to update payments_enabled setting', error);
      throw error;
    }

    this.paymentsCache = { value: enabled, at: Date.now() };
    this.logger.log(`Payments switched ${enabled ? 'ON' : 'OFF'}`);
  }

  async isSuperAdmin(userId: string): Promise<boolean> {
    const { data, error } = await this.supabase.getClient()
      .from('users')
      .select('role')
      .eq('id', userId)
      .single();

    if (error || !data) return false;
    return data.role === 'super_admin';
  }

  /** Strict variant for the admin UI: surfaces a missing table instead of
   *  silently failing closed like the public read does. */
  async paymentsEnabledStrict(): Promise<boolean> {
    const { data, error } = await this.supabase.getClient()
      .from('system_settings')
      .select('value')
      .eq('key', 'payments_enabled')
      .single();

    if (error) {
      if (error.code === 'PGRST205' || /does not exist|Could not find the table/i.test(error.message ?? '')) {
        throw new Error('system_settings table is missing — run supabase/migrations/20261012_system_settings.sql');
      }
      throw error;
    }

    return data?.value === true;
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

  async grantEntitlement(
    userId: string,
    tier: PlanTier,
    durationMonths: number,
    productIdentifier: string,
  ): Promise<EntitlementRecord> {
    const now = new Date();
    const expiration = new Date(now);
    expiration.setMonth(expiration.getMonth() + durationMonths);

    const record = {
      user_id: userId,
      tier,
      entitlement_id: tier === 'premium' ? 'semestra_premium' : 'semestra_pro',
      product_identifier: productIdentifier,
      expiration_date: expiration.toISOString(),
      is_active: true,
      last_synced_at: now.toISOString(),
    };

    const client = this.supabase.getClient();
    const { data, error } = await client
      .from('user_entitlements')
      .upsert(record, { onConflict: 'user_id' })
      .select('*')
      .single();

    if (error) {
      this.logger.error(`Failed to grant entitlement for ${userId}`, error);
      throw error;
    }

    this.logger.log(`Granted ${tier} to user ${userId}, expires ${expiration.toISOString()}`);
    return data as EntitlementRecord;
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
