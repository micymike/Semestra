import { useState, useEffect, useCallback, useRef } from 'react';
import {
  initRevenueCat,
  identifyUser,
  logoutUser,
  getEntitlementState,
  getLimitsForTier,
  addCustomerInfoUpdateListener,
  removeCustomerInfoUpdateListener,
  presentPaywall,
  presentPaywallIfNeeded,
  type EntitlementState,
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

const DEFAULT_STATE: EntitlementState = {
  tier: 'free',
  isPro: false,
  isPremium: false,
  isActive: false,
  expirationDate: null,
  productIdentifier: null,
};

export function useEntitlements(userId?: string): UseEntitlementsResult {
  const [state, setState] = useState<EntitlementState>(DEFAULT_STATE);
  const [loading, setLoading] = useState(true);
  const listenerRef = useRef<((info: any) => void) | null>(null);

  useEffect(() => {
    initRevenueCat();

    if (userId) {
      identifyUser(userId).catch(console.error);
    }

    const loadEntitlements = async () => {
      setLoading(true);
      try {
        const entState = await getEntitlementState();
        setState(entState);
      } catch (error) {
        console.error('[useEntitlements] Failed to load:', error);
      } finally {
        setLoading(false);
      }
    };

    loadEntitlements();

    const listener = (customerInfo: any) => {
      const active = customerInfo?.entitlements?.active ?? {};
      const hasPremium = !!active[ENTITLEMENT_PREMIUM];
      const hasPro = !!active[ENTITLEMENT_PRO] || hasPremium;

      setState({
        tier: hasPremium ? 'premium' : hasPro ? 'pro' : 'free',
        isPro: hasPro,
        isPremium: hasPremium,
        isActive: hasPro || hasPremium,
        expirationDate: active[ENTITLEMENT_PREMIUM]?.expirationDate ?? active[ENTITLEMENT_PRO]?.expirationDate ?? null,
        productIdentifier: active[ENTITLEMENT_PREMIUM]?.productIdentifier ?? active[ENTITLEMENT_PRO]?.productIdentifier ?? null,
      });
    };

    listenerRef.current = listener;
    addCustomerInfoUpdateListener(listener);

    return () => {
      if (listenerRef.current) {
        removeCustomerInfoUpdateListener(listenerRef.current);
      }
    };
  }, [userId]);

  const limits = getLimitsForTier(state.tier);

  const canAccess = useCallback(
    (feature: keyof UsageLimits): boolean => {
      const value = limits[feature];
      if (typeof value === 'boolean') return value;
      if (typeof value === 'number') return value > 0;
      return false;
    },
    [limits]
  );

  const showPaywall = useCallback(async (entitlement?: string): Promise<boolean> => {
    return presentPaywall();
  }, []);

  const showPaywallIfNeeded = useCallback(async (entitlement?: string): Promise<boolean> => {
    const target = entitlement ?? ENTITLEMENT_PRO;
    return presentPaywallIfNeeded(target);
  }, []);

  const refresh = useCallback(async (): Promise<void> => {
    try {
      const entState = await getEntitlementState();
      setState(entState);
    } catch (error) {
      console.error('[useEntitlements] Refresh failed:', error);
    }
  }, []);

  return {
    tier: state.tier,
    isPro: state.isPro,
    isPremium: state.isPremium,
    isFree: !state.isPro && !state.isPremium,
    limits,
    loading,
    canAccess,
    showPaywall,
    showPaywallIfNeeded,
    refresh,
  };
}

export { ENTITLEMENT_PRO, ENTITLEMENT_PREMIUM };