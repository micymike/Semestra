import { Platform } from 'react-native';
import Purchases, { LOG_LEVEL, CustomerInfo, PurchasesOffering, PurchasesPackage, PURCHASES_ERROR_CODE } from 'react-native-purchases';
import RevenueCatUI, { PAYWALL_RESULT } from 'react-native-purchases-ui';


const REVENUECAT_API_KEY = 'test_vMlGBqLcVHiFBUaCxSFaeHRvZvL';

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

let isInitialized = false;

export function initRevenueCat(): void {
  if (isInitialized) return;

  try {
    Purchases.setLogLevel(LOG_LEVEL.DEBUG);

    if (Platform.OS === 'ios') {
      Purchases.configure({ apiKey: REVENUECAT_API_KEY });
    } else if (Platform.OS === 'android') {
      Purchases.configure({ apiKey: REVENUECAT_API_KEY });
    } else {
      Purchases.configure({ apiKey: REVENUECAT_API_KEY });
    }

    isInitialized = true;
    console.log('[RevenueCat] Initialized successfully');
  } catch (error) {
    console.error('[RevenueCat] Failed to initialize:', error);
  }
}

export async function identifyUser(userId: string): Promise<void> {
  if (!isInitialized) return;
  try {
    await Purchases.logIn(userId);
    console.log('[RevenueCat] User identified:', userId);
  } catch (error) {
    console.error('[RevenueCat] Failed to identify user:', error);
  }
}

export async function logoutUser(): Promise<void> {
  if (!isInitialized) return;
  try {
    await Purchases.logOut();
    console.log('[RevenueCat] User logged out');
  } catch (error) {
    console.error('[RevenueCat] Failed to logout user:', error);
  }
}

export async function getEntitlementState(): Promise<EntitlementState> {
  if (!isInitialized) {
    return {
      tier: 'free',
      isPro: false,
      isPremium: false,
      isActive: false,
      expirationDate: null,
      productIdentifier: null,
    };
  }

  try {
    const customerInfo = await Purchases.getCustomerInfo();
    return parseEntitlementState(customerInfo);
  } catch (error) {
    console.error('[RevenueCat] Failed to get customer info:', error);
    return {
      tier: 'free',
      isPro: false,
      isPremium: false,
      isActive: false,
      expirationDate: null,
      productIdentifier: null,
    };
  }
}

function parseEntitlementState(customerInfo: CustomerInfo): EntitlementState {
  const premiumEntitlement = customerInfo.entitlements.active[ENTITLEMENT_PREMIUM];
  const proEntitlement = customerInfo.entitlements.active[ENTITLEMENT_PRO];

  if (premiumEntitlement) {
    return {
      tier: 'premium',
      isPro: true,
      isPremium: true,
      isActive: true,
      expirationDate: premiumEntitlement.expirationDate ?? null,
      productIdentifier: premiumEntitlement.productIdentifier,
    };
  }

  if (proEntitlement) {
    return {
      tier: 'pro',
      isPro: true,
      isPremium: false,
      isActive: true,
      expirationDate: proEntitlement.expirationDate ?? null,
      productIdentifier: proEntitlement.productIdentifier,
    };
  }

  return {
    tier: 'free',
    isPro: false,
    isPremium: false,
    isActive: false,
    expirationDate: null,
    productIdentifier: null,
  };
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

export async function getCustomerInfo(): Promise<CustomerInfo | null> {
  if (!isInitialized) return null;
  try {
    return await Purchases.getCustomerInfo();
  } catch (error) {
    console.error('[RevenueCat] Failed to get customer info:', error);
    return null;
  }
}

export async function getOfferings(): Promise<PurchasesOffering | null> {
  if (!isInitialized) return null;
  try {
    const offerings = await Purchases.getOfferings();
    return offerings.current ?? null;
  } catch (error: any) {
    console.error('[RevenueCat] Failed to get offerings:', error);
    return null;
  }
}

export async function purchasePackage(pkg: PurchasesPackage): Promise<CustomerInfo | null> {
  if (!isInitialized) return null;
  try {
    const { customerInfo } = await Purchases.purchasePackage(pkg);
    return customerInfo;
  } catch (error: any) {
    if (error.code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR) {
      console.log('[RevenueCat] Purchase cancelled by user');
      return null;
    }
    console.error('[RevenueCat] Purchase failed:', error);
    throw error;
  }
}

export async function restorePurchases(): Promise<CustomerInfo | null> {
  if (!isInitialized) return null;
  try {
    const customerInfo = await Purchases.restorePurchases();
    return customerInfo;
  } catch (error) {
    console.error('[RevenueCat] Restore failed:', error);
    throw error;
  }
}

export async function presentPaywall(): Promise<boolean> {
  if (Platform.OS === 'web') {
    const { router } = await import('expo-router');
    router.push('/pricing');
    return false;
  }
  try {
    const result = await RevenueCatUI.presentPaywall();
    return result === PAYWALL_RESULT.PURCHASED || result === PAYWALL_RESULT.RESTORED;
  } catch (error) {
    console.error('[RevenueCat] Failed to present paywall:', error);
    return false;
  }
}

export async function presentPaywallIfNeeded(entitlement: string = ENTITLEMENT_PRO): Promise<boolean> {
  if (Platform.OS === 'web') {
    const state = await getEntitlementState();
    if (state.isPro || state.isPremium) return true;
    const { router } = await import('expo-router');
    router.push('/pricing');
    return false;
  }
  try {
    const result = await RevenueCatUI.presentPaywallIfNeeded({
      requiredEntitlementIdentifier: entitlement,
    });
    return result === PAYWALL_RESULT.PURCHASED || result === PAYWALL_RESULT.RESTORED;
  } catch (error) {
    console.error('[RevenueCat] Failed to present paywall if needed:', error);
    return false;
  }
}

export async function presentCustomerCenter(): Promise<void> {
  try {
    await RevenueCatUI.presentCustomerCenter();
  } catch (error) {
    console.error('[RevenueCat] Failed to present customer center:', error);
  }
}

export function addCustomerInfoUpdateListener(
  listener: (customerInfo: CustomerInfo) => void
): void {
  if (!isInitialized) return;
  Purchases.addCustomerInfoUpdateListener(listener);
}

export function removeCustomerInfoUpdateListener(
  listener: (customerInfo: CustomerInfo) => void
): void {
  if (!isInitialized) return;
  Purchases.removeCustomerInfoUpdateListener(listener);
}