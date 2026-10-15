/**
 * stock-images.ts — openly-licensed stock photos for slide image panels.
 *
 * Provider: Openverse (api.openverse.org) — 800M+ Creative-Commons images,
 * no API key, anonymous throttle ≈1 req/sec. Calls are sequential and
 * capped, and every failure resolves to "no image" (the slide renders the
 * typographic layout instead). Never throws.
 *
 * Pure logic + fetch only (no React Native imports) so it is unit-testable
 * with a mocked fetch.
 */

import type { SlideDeck } from './slide-deck';

export interface StockPhoto {
  url: string;
  alt: string;
  credit?: string;
}

const OPENVERSE_IMAGES = 'https://api.openverse.org/v1/images/';
const FETCH_TIMEOUT_MS = 12000;
/** Layouts where the side image panel works (heroes + body copy). */
const IMAGEABLE_LAYOUTS = new Set(['title', 'bullets']);
/** Max photos resolved per deck (title + 2 key slides). */
export const MAX_DECK_IMAGES = 3;

export async function searchStockImage(query: string, timeoutMs = FETCH_TIMEOUT_MS): Promise<StockPhoto | null> {
  const q = (query || '').trim();
  if (!q) return null;
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const res = await fetch(
      `${OPENVERSE_IMAGES}?q=${encodeURIComponent(q)}&page_size=3&filter_dead=false`,
      ctrl ? { signal: ctrl.signal } : undefined,
    );
    if (!res.ok) return null;
    const data = await res.json().catch(() => null);
    const results = Array.isArray((data as any)?.results) ? (data as any).results : [];
    for (const r of results) {
      const url = typeof r?.url === 'string' ? r.url.trim() : '';
      if (!/^https:\/\//i.test(url)) continue;
      const title = typeof r?.title === 'string' ? r.title.trim() : '';
      const creator = typeof r?.creator === 'string' ? r.creator.trim() : '';
      const photo: StockPhoto = { url, alt: (title || q).slice(0, 120) };
      if (creator) photo.credit = `${title || 'Photo'} by ${creator}`.slice(0, 120);
      return photo;
    }
    return null;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Attach resolved photos to a deck in place (title first, then content
 * order). Call after parsing, before encoding — URLs persist in chat history.
 * Respects the anonymous throttle by fetching sequentially.
 */
export async function resolveDeckImages(deck: SlideDeck, max = MAX_DECK_IMAGES): Promise<void> {
  if (!deck || !Array.isArray(deck.slides)) return;
  const targets = deck.slides.filter(
    (s) => IMAGEABLE_LAYOUTS.has(s.layout) && s.imageQuery && !s.image,
  );
  targets.sort((a, b) => (a.layout === 'title' ? -1 : b.layout === 'title' ? 1 : 0));
  for (const slide of targets.slice(0, Math.max(0, max))) {
    const photo = await searchStockImage(slide.imageQuery as string);
    if (photo) {
      slide.image = { url: photo.url, alt: photo.alt, credit: photo.credit };
    }
  }
}
