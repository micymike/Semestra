import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import { useAuth } from '@/contexts/auth-context';
import { AdCampaign, AdService, resolveAdTarget } from '@/lib/ads-service';
import { useDataWithCache } from '@/lib/use-data-with-cache';

export const AD_PLACEMENT = 'global_banner';

// Flows where an ad would compete with what the user is actively doing. Keep the
// banner out of these — non-blocking means it never sits on top of real work.
const FOCUSED_ROUTES = ['ai-tutor', 'chat', 'quiz', 'flashcards', 'study'];

export function isAdSuppressed(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  const route = pathname.toLowerCase();
  return FOCUSED_ROUTES.some((focused) => route.includes(focused));
}

export function useAds(placement: string = AD_PLACEMENT, suppressed = false) {
  const { user, role } = useAuth();
  const [hidden, setHidden] = useState(false);

  const { data } = useDataWithCache({
    cacheKey: `@cache_ads_${placement}_${role || 'guest'}`,
    fetchFn: () => AdService.getCampaignForPlacement(placement, { role }),
  });

  const campaign = (data as AdCampaign | null) ?? null;

  // Resolve the persisted dismissal whenever the served campaign changes.
  useEffect(() => {
    let alive = true;
    if (!campaign) {
      setHidden(false);
      return;
    }
    AdService.isDismissed(campaign.id).then((dismissed) => {
      if (alive) setHidden(dismissed);
    });
    return () => {
      alive = false;
    };
  }, [campaign]);

  useEffect(() => {
    if (campaign && !hidden && !suppressed) {
      AdService.logImpression(campaign, Platform.OS, user?.id);
    }
  }, [campaign, hidden, suppressed, user?.id]);

  const dismiss = useCallback(() => {
    if (!campaign) return;
    setHidden(true);
    AdService.dismiss(campaign.id);
  }, [campaign]);

  const registerClick = useCallback(() => {
    if (campaign) AdService.logClick(campaign, Platform.OS, user?.id);
  }, [campaign, user?.id]);

  const target = useMemo(() => resolveAdTarget(campaign?.cta_url), [campaign?.cta_url]);

  return {
    campaign: campaign && !hidden && !suppressed ? campaign : null,
    target,
    dismiss,
    registerClick,
  };
}
