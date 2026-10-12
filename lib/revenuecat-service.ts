import { supabase } from './supabase-client';

export const ENTITLEMENT_PRO = 'semestra_pro';
export const ENTITLEMENT_PREMIUM = 'semestra_premium';

export type PlanTier = 'free' | 'pro' | 'premium';

export interface EntitlementState {
  tier: PlanTier;
  isPro: boolean;
  isPremium: boolean;
  isActive: boolean;
  expirationDate: string | null;
  productIdentifier: string | null;
}

export interface UsageLimits {
  aiMessagesPerDay: number;
  flashcardDecksPerMonth: number;
  vaultQueriesPerDay: number;
  noteSummariesPerDay: number;
  notesSummariesPerDay: number;
  fileAttachmentsPerMessage: number;
  imageAttachmentsPerDay: number;
  podcastEpisodesPerMonth: number;
  conversationHistoryDays: number;
  hasCloudSync: boolean;
  hasExamSimulator: boolean;
  hasEssayWriter: boolean;
  hasPodcast: boolean;
  hasPlanner: boolean;
  hasClassRep: boolean;
  hasAIMarking: boolean;
  hasWeakTopicAnalysis: boolean;
  hasRevisionPlans: boolean;
  hasPriorityAI: boolean;
  hasAds: boolean;
  hasDeepThinking: boolean;
  hasGuidedLearning: boolean;
  hasHumanLikeMode: boolean;
  mockExamsPerMonth: number;
  deepThinkingUsesPerDay: number;
  guidedLearningUsesPerDay: number;
}

const FREE_LIMITS: UsageLimits = {
  aiMessagesPerDay: 15,
  flashcardDecksPerMonth: 2,
  vaultQueriesPerDay: 5,
  noteSummariesPerDay: 3,
  notesSummariesPerDay: 3,
  fileAttachmentsPerMessage: 1,
  imageAttachmentsPerDay: 3,
  podcastEpisodesPerMonth: 0,
  conversationHistoryDays: 7,
  hasCloudSync: false,
  hasExamSimulator: true,
  hasEssayWriter: false,
  hasPodcast: false,
  hasPlanner: true,
  hasClassRep: true,
  hasAIMarking: false,
  hasWeakTopicAnalysis: false,
  hasRevisionPlans: false,
  hasPriorityAI: false,
  hasAds: true,
  hasDeepThinking: true,
  hasGuidedLearning: true,
  hasHumanLikeMode: false,
  mockExamsPerMonth: 1,
  deepThinkingUsesPerDay: 3,
  guidedLearningUsesPerDay: 3,
};

const PRO_LIMITS: UsageLimits = {
  aiMessagesPerDay: Infinity,
  flashcardDecksPerMonth: Infinity,
  vaultQueriesPerDay: Infinity,
  noteSummariesPerDay: Infinity,
  notesSummariesPerDay: Infinity,
  fileAttachmentsPerMessage: 5,
  imageAttachmentsPerDay: Infinity,
  podcastEpisodesPerMonth: 10,
  conversationHistoryDays: Infinity,
  hasCloudSync: true,
  hasExamSimulator: true,
  hasEssayWriter: false,
  hasPodcast: true,
  hasPlanner: true,
  hasClassRep: true,
  hasAIMarking: false,
  hasWeakTopicAnalysis: false,
  hasRevisionPlans: false,
  hasPriorityAI: false,
  hasAds: false,
  hasDeepThinking: true,
  hasGuidedLearning: true,
  hasHumanLikeMode: true,
  mockExamsPerMonth: 10,
  deepThinkingUsesPerDay: Infinity,
  guidedLearningUsesPerDay: Infinity,
};

const PREMIUM_LIMITS: UsageLimits = {
  aiMessagesPerDay: Infinity,
  flashcardDecksPerMonth: Infinity,
  vaultQueriesPerDay: Infinity,
  noteSummariesPerDay: Infinity,
  notesSummariesPerDay: Infinity,
  fileAttachmentsPerMessage: 5,
  imageAttachmentsPerDay: Infinity,
  podcastEpisodesPerMonth: Infinity,
  conversationHistoryDays: Infinity,
  hasCloudSync: true,
  hasExamSimulator: true,
  hasEssayWriter: true,
  hasPodcast: true,
  hasPlanner: true,
  hasClassRep: true,
  hasAIMarking: true,
  hasWeakTopicAnalysis: true,
  hasRevisionPlans: true,
  hasPriorityAI: true,
  hasAds: false,
  hasDeepThinking: true,
  hasGuidedLearning: true,
  hasHumanLikeMode: true,
  mockExamsPerMonth: Infinity,
  deepThinkingUsesPerDay: Infinity,
  guidedLearningUsesPerDay: Infinity,
};

const FREE_STATE: EntitlementState = {
  tier: 'free',
  isPro: false,
  isPremium: false,
  isActive: false,
  expirationDate: null,
  productIdentifier: null,
};

export function initRevenueCat(): void {}

export async function identifyUser(_userId: string): Promise<void> {}

export async function logoutUser(): Promise<void> {}

export async function getEntitlementState(): Promise<EntitlementState> {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return FREE_STATE;

    const { data, error } = await supabase
      .from('user_entitlements')
      .select('*')
      .eq('user_id', user.id)
      .single();

    if (error || !data) return FREE_STATE;

    const now = new Date();
    const isExpired = data.expiration_date && new Date(data.expiration_date) < now;

    if (isExpired || !data.is_active) return FREE_STATE;

    return {
      tier: data.tier,
      isPro: data.tier === 'pro' || data.tier === 'premium',
      isPremium: data.tier === 'premium',
      isActive: true,
      expirationDate: data.expiration_date,
      productIdentifier: data.product_identifier,
    };
  } catch {
    return FREE_STATE;
  }
}

export function getLimitsForTier(tier: PlanTier): UsageLimits {
  switch (tier) {
    case 'premium':
      return PREMIUM_LIMITS;
    case 'pro':
      return PRO_LIMITS;
    default:
      return FREE_LIMITS;
  }
}

export async function presentPaywall(): Promise<boolean> {
  // TEMPORARILY DISABLED — legal review in progress
  // const { router } = await import('expo-router');
  // router.push('/pricing');
  return true;
}

export async function presentPaywallIfNeeded(_entitlement: string = ENTITLEMENT_PRO): Promise<boolean> {
  // TEMPORARILY DISABLED — legal review in progress
  // const state = await getEntitlementState();
  // if (state.isPro || state.isPremium) return true;
  // return presentPaywall();
  return true;
}

export async function presentCustomerCenter(): Promise<void> {
  // TEMPORARILY DISABLED — legal review in progress
  // const { router } = await import('expo-router');
  // router.push('/pricing');
}

export async function restorePurchases(): Promise<any> {
  return null;
}

type EntitlementListener = (state: EntitlementState) => void;
const listeners: Set<EntitlementListener> = new Set();
let realtimeChannel: any = null;

export function addCustomerInfoUpdateListener(listener: EntitlementListener): void {
  listeners.add(listener);

  if (!realtimeChannel) {
    realtimeChannel = (supabase as any)
      .channel('user_entitlements_changes')
      .on('postgres_changes', { event: '*', table: 'user_entitlements' }, async () => {
        const state = await getEntitlementState();
        listeners.forEach((l) => l(state));
      })
      .subscribe();
  }
}

export function removeCustomerInfoUpdateListener(listener: EntitlementListener): void {
  listeners.delete(listener);
  if (listeners.size === 0 && realtimeChannel) {
    supabase.removeChannel(realtimeChannel);
    realtimeChannel = null;
  }
}
