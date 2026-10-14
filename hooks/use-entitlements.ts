import { useState, useCallback } from 'react';
import {
  getLimitsForTier,
  type UsageLimits,
  type PlanTier,
  ENTITLEMENT_PRO,
  ENTITLEMENT_PREMIUM,
} from '@/lib/revenuecat-service';

export interface UseEntitlementsResult {
  tier: PlanTier;
  isPro: boolean;
  isPremium: boolean;
  isFree: boolean;
  limits: UsageLimits;
  loading: boolean;
  canAccess: (feature: keyof UsageLimits) => boolean;
  showPaywall: (entitlement?: string) => Promise<boolean>;
  showPaywallIfNeeded: (entitlement?: string) => Promise<boolean>;
  refresh: () => Promise<void>;
}

/**
 * Payment is temporarily disabled (legal review).
 * All users get full premium access — nothing is locked.
 * To re-enable, restore the original entitlement loading logic.
 */
export function useEntitlements(_userId?: string): UseEntitlementsResult {
  const [loading] = useState(false);

  const limits = getLimitsForTier('premium');

  const canAccess = useCallback(
    (_feature: keyof UsageLimits): boolean => true,
    []
  );

  const showPaywall = useCallback(async (): Promise<boolean> => true, []);
  const showPaywallIfNeeded = useCallback(async (): Promise<boolean> => true, []);
  const refresh = useCallback(async (): Promise<void> => {}, []);

  return {
    tier: 'premium',
    isPro: true,
    isPremium: true,
    isFree: false,
    limits,
    loading,
    canAccess,
    showPaywall,
    showPaywallIfNeeded,
    refresh,
  };
}

export { ENTITLEMENT_PRO, ENTITLEMENT_PREMIUM };
