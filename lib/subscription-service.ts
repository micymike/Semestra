import { BACKEND_URL } from './api-config';
import { supabase } from './supabase-client';

export type SubscriptionTier = 'free' | 'pro' | 'premium';
export type BillingPeriod = 'monthly' | 'semester';

export type FeatureKey =
  | 'local_notes'
  | 'browse_public_notes'
  | 'partner_chat'
  | 'cloud_sync'
  | 'note_sharing'
  | 'quiz_generator'
  | 'flashcards'
  | 'ai_transcription'
  | 'pomodoro'
  | 'card_view'
  | 'bookmark_tags'
  | 'google_meet_sessions'
  | 'ai_chat'
  | 'mock_exam_generator'
  | 'jkuat_exam_generator'
  | 'ai_exam_predictor'
  | 'ai_marks_written_answers'
  | 'weak_topic_analysis'
  | 'personalized_revision_plans'
  | 'blackboard_tools'
  | 'live_study_support'
  | 'priority_ai_processing';

// BACKEND_URL imported from ./api-config

const TIER_FEATURES: Record<SubscriptionTier, FeatureKey[]> = {
  free: ['local_notes', 'browse_public_notes', 'partner_chat', 'quiz_generator', 'flashcards'],
  pro: [
    'local_notes',
    'browse_public_notes',
    'partner_chat',
    'cloud_sync',
    'note_sharing',
    'quiz_generator',
    'flashcards',
    'ai_transcription',
    'pomodoro',
    'card_view',
    'bookmark_tags',
    'google_meet_sessions',
    'ai_chat',
  ],
  premium: [
    'local_notes',
    'browse_public_notes',
    'partner_chat',
    'cloud_sync',
    'note_sharing',
    'quiz_generator',
    'flashcards',
    'ai_transcription',
    'pomodoro',
    'card_view',
    'bookmark_tags',
    'google_meet_sessions',
    'ai_chat',
    'mock_exam_generator',
    'jkuat_exam_generator',
    'ai_exam_predictor',
    'ai_marks_written_answers',
    'weak_topic_analysis',
    'personalized_revision_plans',
    'blackboard_tools',
    'live_study_support',
    'priority_ai_processing',
  ],
};

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token
    ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
    : { 'Content-Type': 'application/json' };
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${BACKEND_URL}${path}`, {
    ...init,
    headers: {
      ...(await authHeaders()),
      ...(init?.headers || {}),
    },
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.message || payload?.error || 'Subscription request failed');
  }
  return payload as T;
}

function normalizeTier(planId?: string): SubscriptionTier {
  if (planId === 'go' || planId === 'pro') return 'pro';
  if (planId === 'premium') return 'premium';
  return 'free';
}

export const SubscriptionService = {
  async getTier(): Promise<SubscriptionTier> {
    try {
      const payload = await apiFetch<{ subscription?: { plan_id?: string } }>('/subscriptions/me');
      return normalizeTier(payload.subscription?.plan_id);
    } catch (error) {
      console.warn('[SubscriptionService] Falling back to Free tier:', error);
      return 'free';
    }
  },

  async getCurrentPlan() {
    const payload = await apiFetch<{ subscription: any }>('/subscriptions/me');
    return payload.subscription;
  },

  async createCheckout(planId: Exclude<SubscriptionTier, 'free'>, billingPeriod: BillingPeriod) {
    const payload = await apiFetch<{
      checkout: {
        transaction_id: string;
        merchant_reference: string;
        order_tracking_id: string;
        redirect_url: string;
      };
    }>('/subscriptions/checkout', {
      method: 'POST',
      body: JSON.stringify({ plan_id: planId, billing_period: billingPeriod }),
    });
    return payload.checkout;
  },

  async startPremiumTrial(deviceHash?: string) {
    const payload = await apiFetch<{ trial: any }>('/subscriptions/trial/start', {
      method: 'POST',
      body: JSON.stringify({ device_hash: deviceHash }),
    });
    return payload.trial;
  },

  async setTier(_tier: SubscriptionTier): Promise<void> {
    // Paid access is intentionally not writable from the device anymore.
    // Use createCheckout(); the callback + reconciliation activate the plan.
  },

  async clearTier(): Promise<void> {
    // Server-owned subscriptions cannot be cleared locally.
  },

  async hasFeature(feature: FeatureKey): Promise<boolean> {
    try {
      const payload = await apiFetch<{ allowed: boolean }>('/subscriptions/feature/check', {
        method: 'POST',
        body: JSON.stringify({ feature_key: feature }),
      });
      return payload.allowed;
    } catch {
      return this.featuresFor('free').includes(feature);
    }
  },

  async consumeAiCredit(action: string) {
    return apiFetch<{ usage: any }>('/subscriptions/usage/consume', {
      method: 'POST',
      body: JSON.stringify({ action }),
    });
  },

  featuresFor(tier: SubscriptionTier): FeatureKey[] {
    return TIER_FEATURES[tier] || TIER_FEATURES.free;
  },
};
