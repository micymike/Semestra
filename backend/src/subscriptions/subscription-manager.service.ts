import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import {
  AiAction,
  BillingPeriod,
  FeatureKey,
  getPaidPlanDurationDays,
  PLAN_CATALOG,
  PlanId,
  TRIAL_DAYS,
} from './subscription.constants';
import { hashValue } from './privacy';

@Injectable()
export class SubscriptionManagerService {
  private readonly logger = new Logger(SubscriptionManagerService.name);

  constructor(private readonly supabaseService: SupabaseService) {}

  private get supabase() {
    return this.supabaseService.getClient();
  }

  async getCurrentPlan(userId: string) {
    const now = new Date().toISOString();
    const { data, error } = await this.supabase
      .from('user_subscriptions')
      .select('*')
      .eq('user_id', userId)
      .in('status', ['active', 'trialing'])
      .or(`ends_at.is.null,ends_at.gt.${now}`)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;

    const planId = (data?.plan_id || 'free') as PlanId;
    const plan = PLAN_CATALOG[planId] || PLAN_CATALOG.free;
    return {
      plan_id: plan.id,
      label: plan.label,
      status: data?.status || 'free',
      source: data?.source || 'system',
      started_at: data?.starts_at || null,
      ends_at: data?.ends_at || null,
      features: plan.features,
      ai_daily_limits: plan.aiDailyLimits,
    };
  }

  async canUseFeature(userId: string, featureKey: FeatureKey | string) {
    const current = await this.getCurrentPlan(userId);
    const allowed = current.features.includes(featureKey as FeatureKey);
    return {
      allowed,
      plan_id: current.plan_id,
      feature_key: featureKey,
      upgrade_cta: allowed ? null : this.getUpgradeCta(featureKey),
    };
  }

  async consumeAiCredit(userId: string, action: AiAction | string) {
    const current = await this.getCurrentPlan(userId);
    const plan = PLAN_CATALOG[current.plan_id as PlanId] || PLAN_CATALOG.free;
    const dailyLimit = plan.aiDailyLimits[action as AiAction];

    if (dailyLimit === undefined) {
      throw new BadRequestException('Unknown AI usage action');
    }

    if (dailyLimit === -1) {
      return { allowed: true, remaining: null, limit: -1, used: null };
    }

    if (dailyLimit <= 0) {
      throw new ForbiddenException(this.getUpgradeCta(action));
    }

    const { data, error } = await this.supabase.rpc('consume_feature_usage_credit', {
      p_user_id: userId,
      p_feature_key: action,
      p_limit: dailyLimit,
    });

    if (error) throw error;
    if (!data?.allowed) {
      throw new ForbiddenException(this.getUpgradeCta(action));
    }

    return data;
  }

  async startPremiumTrialIfEligible(userId: string, input: { ip?: string; userAgent?: string; deviceHash?: string }) {
    const { data, error } = await this.supabase.rpc('start_premium_trial_if_eligible', {
      p_user_id: userId,
      p_ip_hash: hashValue(input.ip),
      p_user_agent_hash: hashValue(input.userAgent),
      p_device_hash: hashValue(input.deviceHash),
      p_trial_days: TRIAL_DAYS,
    });

    if (error) throw error;
    return data;
  }

  async activatePaidSubscription(input: {
    userId: string;
    planId: PlanId;
    billingPeriod: BillingPeriod;
    paymentTransactionId: string;
    providerTransactionId: string;
  }) {
    const startsAt = new Date();
    const endsAt = new Date(startsAt.getTime() + getPaidPlanDurationDays(input.billingPeriod) * 24 * 60 * 60 * 1000);

    const { data, error } = await this.supabase.rpc('activate_subscription_from_payment', {
      p_user_id: input.userId,
      p_plan_id: input.planId,
      p_billing_period: input.billingPeriod,
      p_payment_transaction_id: input.paymentTransactionId,
      p_provider_transaction_id: input.providerTransactionId,
      p_starts_at: startsAt.toISOString(),
      p_ends_at: endsAt.toISOString(),
    });

    if (error) {
      this.logger.error('Failed to activate paid subscription', error);
      throw error;
    }
    return data;
  }

  getUpgradeCta(featureKey: string): string {
    const ctas: Record<string, string> = {
      ai_marks_written_answers: 'Unlock AI Marking to see how an examiner would grade this.',
      mock_exam_generator: 'Unlock Mock Exams to rehearse under real exam pressure.',
      jkuat_exam_generator: 'Unlock JKUAT-style papers built around your revision material.',
      cloud_sync: 'Upgrade to Pro to keep notes synced safely across devices.',
      note_sharing: 'Upgrade to Pro to share notes with study partners.',
      ai_transcription: 'Upgrade to Pro for AI transcription, or Premium for unlimited transcription.',
      blackboard_tools: 'Unlock Premium Blackboard tools for live study sessions.',
    };
    return ctas[featureKey] || 'Upgrade your Semestra plan to unlock this study tool.';
  }
}
