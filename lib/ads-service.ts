// House / direct-sold ads service.
//
// Backend-driven: campaigns live in the `ad_campaigns` table (Supabase), so a
// campaign can be changed or killed without shipping an app build. Third-party
// network creatives are NOT fetched here — that has to go through the network's
// own on-device SDK.
//
// Strictly non-blocking: every method swallows its own errors and degrades to
// "no ad". A failed ad fetch must never delay a screen or throw into the UI.

import { DataCache } from './data-cache';
import { supabase } from './supabase-client';

export interface AdCampaign {
  id: string;
  title: string;
  body: string | null;
  image_url: string | null;
  cta_label: string | null;
  cta_url: string | null;
  placement: string;
  accent_color: string | null;
  priority: number;
  weight: number;
  target_roles: string[] | null;
  target_course_ids: string[] | null;
  starts_at: string | null;
  ends_at: string | null;
}

export interface AdContext {
  role?: string | null;
  courseIds?: string[] | null;
}

export type AdPlatform = 'ios' | 'android' | 'web' | 'windows' | string;

export type AdTarget =
  | { kind: 'internal'; path: string }
  | { kind: 'external'; url: string }
  | { kind: 'none' };

const DISMISSED_KEY = '@ads_dismissed';
const IMPRESSION_KEY = (id: string) => `@ads_impression_${id}`;
const DISMISS_TTL_MS = 24 * 60 * 60 * 1000;

/** Classify a campaign CTA so each platform can route it its own way. */
export function resolveAdTarget(ctaUrl: string | null | undefined): AdTarget {
  if (!ctaUrl) return { kind: 'none' };
  const value = ctaUrl.trim();
  if (!value) return { kind: 'none' };
  if (value.startsWith('/')) return { kind: 'internal', path: value };
  if (/^https?:\/\//i.test(value)) return { kind: 'external', url: value };
  return { kind: 'none' };
}

type DismissedMap = Record<string, number>;

export class AdService {
  /**
   * Fetch the campaign to show for a placement, or null. Safe to call on every
   * launch — returns null on any failure rather than throwing.
   */
  static async getCampaignForPlacement(
    placement: string,
    ctx: AdContext = {},
  ): Promise<AdCampaign | null> {
    try {
      const { data, error } = await supabase
        .from('ad_campaigns')
        .select(
          'id,title,body,image_url,cta_label,cta_url,placement,accent_color,priority,weight,target_roles,target_course_ids,starts_at,ends_at',
        )
        .eq('placement', placement)
        .eq('is_active', true)
        .order('priority', { ascending: false });

      if (error || !data) return null;

      const eligible = (data as AdCampaign[]).filter((c) => this.isLive(c) && this.matchesAudience(c, ctx));
      return this.pick(eligible);
    } catch {
      return null;
    }
  }

  /** A campaign is live if it is inside its scheduling window. */
  static isLive(campaign: AdCampaign): boolean {
    const now = Date.now();
    if (campaign.starts_at && Date.parse(campaign.starts_at) > now) return false;
    if (campaign.ends_at && Date.parse(campaign.ends_at) < now) return false;
    return true;
  }

  /** Empty/NULL audience means everyone. Course targeting needs course ids. */
  static matchesAudience(campaign: AdCampaign, ctx: AdContext): boolean {
    const roles = campaign.target_roles;
    if (roles && roles.length > 0) {
      if (!ctx.role || !roles.includes(ctx.role)) return false;
    }

    const courses = campaign.target_course_ids;
    if (courses && courses.length > 0) {
      const owned = ctx.courseIds || [];
      if (owned.length === 0) return false;
      if (!courses.some((id) => owned.includes(id))) return false;
    }

    return true;
  }

  /**
   * Pick one campaign. Highest priority tier wins, then weighted-random within
   * that tier so multiple campaigns rotate instead of one starving the rest.
   */
  static pick(campaigns: AdCampaign[]): AdCampaign | null {
    if (campaigns.length === 0) return null;

    const topPriority = Math.max(...campaigns.map((c) => c.priority ?? 0));
    const tier = campaigns.filter((c) => (c.priority ?? 0) === topPriority);

    const weightOf = (c: AdCampaign) => Math.max(1, c.weight ?? 1);
    const total = tier.reduce((sum, c) => sum + weightOf(c), 0);
    let roll = Math.random() * total;

    for (const campaign of tier) {
      roll -= weightOf(campaign);
      if (roll <= 0) return campaign;
    }
    return tier[tier.length - 1];
  }

  // ── Dismissal (persisted, 24h) ─────────────────────────────────────────────

  static async isDismissed(campaignId: string): Promise<boolean> {
    try {
      const map = (await DataCache.getCachedData<DismissedMap>(DISMISSED_KEY)) || {};
      const until = map[campaignId];
      return typeof until === 'number' && until > Date.now();
    } catch {
      return false;
    }
  }

  static async dismiss(campaignId: string): Promise<void> {
    try {
      const map = (await DataCache.getCachedData<DismissedMap>(DISMISSED_KEY)) || {};
      map[campaignId] = Date.now() + DISMISS_TTL_MS;
      await DataCache.setCachedData(DISMISSED_KEY, map);
    } catch {
      // Non-blocking: a failed dismiss just means the ad may reappear.
    }
  }

  // ── Analytics (fire-and-forget, once per campaign per day) ─────────────────

  static async logImpression(campaign: AdCampaign, platform: AdPlatform, userId?: string | null): Promise<void> {
    const key = IMPRESSION_KEY(campaign.id);
    try {
      const seen = await DataCache.getCachedData<string>(key);
      if (seen === this.today()) return;
      await DataCache.setCachedData(key, this.today());
    } catch {
      // If we can't read the guard, still log — better a duplicate than a miss.
    }
    this.insertEvent(campaign.id, 'impression', platform, userId, campaign.placement);
  }

  static async logClick(campaign: AdCampaign, platform: AdPlatform, userId?: string | null): Promise<void> {
    this.insertEvent(campaign.id, 'click', platform, userId, campaign.placement);
  }

  private static insertEvent(
    campaignId: string,
    eventType: 'impression' | 'click' | 'dismiss',
    platform: AdPlatform,
    userId?: string | null,
    placement?: string | null,
  ): void {
    // Deliberately not awaited: analytics must never block a tap or a render.
    supabase
      .from('ad_events')
      .insert({
        campaign_id: campaignId,
        user_id: userId || null,
        event_type: eventType,
        platform,
        placement: placement || null,
      })
      .then(() => {}, () => {});
  }

  private static today(): string {
    return new Date().toISOString().slice(0, 10);
  }
}
