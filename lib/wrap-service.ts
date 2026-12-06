import { Platform } from 'react-native';
import { BACKEND_URL } from './api-config';
import { supabase } from './supabase-client';
import { storage } from './storage';

export const WRAP_2026_ENABLED = process.env.EXPO_PUBLIC_WRAP_2026_ENABLED !== 'false';
export type WrapSource = 'visits' | 'messages' | 'notes' | 'podcasts' | 'appTime';
export interface WrapSnapshot {
  year: 2026; version: 1 | 2; id: string; generatedAt: string;
  period: { start: string; end: string; timeZone: 'Africa/Nairobi'; preview: boolean };
  variant: 'full' | 'mini' | 'welcome'; persona: { title: string; description: string } | null;
  facts: { id: WrapSource; value: number; label: string; displayValue?: string }[];
  cards: { id: string; eyebrow: string; headline: string; body: string; value?: string; accent: 'teal' | 'amber' | 'lilac'; scene?: 'burst' | 'orbit' | 'stack' | 'cassette' | 'clock' | 'crown'; sticker?: string; glyph?: string; caption?: string }[];
  unavailableSources: WrapSource[];
}

export function resolveWrapBackend(platform: string, hostname?: string): string {
  const override = process.env.EXPO_PUBLIC_WRAP_BACKEND_URL?.trim();
  if (override) return override.endsWith('/') ? override.slice(0, -1) : override;
  if (platform === 'web' && ['localhost', '127.0.0.1', '[::1]', '::1'].includes(hostname ?? '')) return 'http://localhost:3001';
  return BACKEND_URL;
}
const backend = () => resolveWrapBackend(Platform.OS, typeof window !== 'undefined' ? window.location?.hostname : undefined);
const cacheKey = (owner: string) => '@semestra_wrap_2026_v2:' + backend() + ':' + owner;

export function isWrapSnapshot(value: unknown): value is WrapSnapshot {
  const data = value as WrapSnapshot;
  const text = (value: unknown, max = 2000) => typeof value === 'string' && value.length <= max;
  const sources = ['visits', 'messages', 'notes', 'podcasts', 'appTime'];
  return !!data && data.year === 2026 && [1, 2].includes(data.version) && typeof data.id === 'string' &&
    Number.isFinite(Date.parse(data.generatedAt)) && ['full', 'mini', 'welcome'].includes(data.variant) &&
    !!data.period && Number.isFinite(Date.parse(data.period.start)) && Number.isFinite(Date.parse(data.period.end)) &&
    typeof data.period.preview === 'boolean' && data.period.timeZone === 'Africa/Nairobi' &&
    data.period.start === '2025-12-31T21:00:00.000Z' && Date.parse(data.period.end) > Date.parse(data.period.start) && Date.parse(data.period.end) <= Date.parse('2026-12-31T21:00:00.000Z') &&
    Array.isArray(data.cards) && data.cards.length >= 2 && data.cards.length <= 9 &&
    data.cards.every((card) => !!card && text(card.id, 80) && text(card.headline) && text(card.eyebrow) && text(card.body) && (card.value === undefined || text(card.value, 100)) && ['teal', 'amber', 'lilac'].includes(card.accent) && ['sticker', 'glyph', 'caption'].every((key) => card[key] === undefined || text(card[key], 120)) && (card.scene === undefined || ['burst', 'orbit', 'stack', 'cassette', 'clock', 'crown'].includes(card.scene))) &&
    Array.isArray(data.facts) && data.facts.length <= 5 && data.facts.every((fact) => !!fact && sources.includes(fact.id) && Number.isSafeInteger(fact.value) && fact.value > 0 && text(fact.label, 100) && (fact.displayValue === undefined || text(fact.displayValue, 100))) &&
    Array.isArray(data.unavailableSources) && data.unavailableSources.length <= 5 && data.unavailableSources.every((source) => sources.includes(source)) &&
    (!data.persona || (text(data.persona.title, 100) && text(data.persona.description)));
}

class WrapRequestError extends Error {
  constructor(public status: number) { super(status === 401 ? 'Please sign in again to see your Wrap.' : status === 404 ? 'Your Wrap isn’t available right now.' : 'Your Wrap is taking a little longer. Please try again soon.'); }
}
async function currentSession(owner: string) {
  const { data } = await supabase.auth.getSession();
  if (!data.session?.access_token || data.session.user.id !== owner) throw new WrapRequestError(401);
  return data.session;
}
async function request<T>(owner: string, path: string, method: string, consume: (response: Response) => Promise<T>): Promise<T> {
  const session = await currentSession(owner);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(backend() + '/wrap/2026' + path, { method, headers: { Authorization: 'Bearer ' + session.access_token }, signal: controller.signal });
    await currentSession(owner);
    if (!response.ok) throw new WrapRequestError(response.status);
    const result = await consume(response);
    await currentSession(owner);
    return result;
  } finally { clearTimeout(timer); }
}
export async function loadWrap(owner: string): Promise<{ snapshot: WrapSnapshot; offline: boolean }> {
  try {
    const data = await request(owner, '?version=2', 'GET', (response) => response.json());
    if (!isWrapSnapshot(data)) throw new Error('Invalid Wrap');
    await currentSession(owner);
    await storage.saveRawData(cacheKey(owner), data);
    return { snapshot: data, offline: false };
  } catch (error) {
    if (error instanceof WrapRequestError && [401, 403, 404].includes(error.status)) throw error;
    await currentSession(owner);
    const cached = await storage.getRawData<WrapSnapshot>(cacheKey(owner));
    const age = cached ? Date.now() - Date.parse(cached.generatedAt) : Infinity;
    const currentPreview = Date.now() < Date.parse('2026-12-31T21:00:00.000Z');
    if (isWrapSnapshot(cached) && age >= 0 && age < 7 * 86400000 && cached.period.preview === currentPreview) return { snapshot: cached, offline: true };
    throw new Error('Your Wrap is taking a little longer. Please try again soon.');
  }
}
export async function fetchWrapImage(owner: string, format: 'portrait' | 'square'): Promise<Uint8Array> {
  return request(owner, '/share?format=' + format, 'POST', async (response) => {
    if (!response.headers.get('content-type')?.includes('image/png')) throw new Error('Please try sharing again.');
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length > 5_000_000 || bytes.length < 8 || bytes[0] !== 137 || bytes[1] !== 80 || bytes[2] !== 78 || bytes[3] !== 71) throw new Error('Please try sharing again.');
    return bytes;
  });
}
export function pngDataUri(bytes: Uint8Array): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let result = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = bytes[i + 1] ?? 0, c = bytes[i + 2] ?? 0;
    result += chars[a >> 2] + chars[((a & 3) << 4) | (b >> 4)] + (i + 1 < bytes.length ? chars[((b & 15) << 2) | (c >> 6)] : '=') + (i + 2 < bytes.length ? chars[c & 63] : '=');
  }
  return 'data:image/png;base64,' + result;
}
export async function forgetWrap(owner: string): Promise<void> {
  await request(owner, '', 'DELETE', async () => undefined);
  await storage.saveRawData(cacheKey(owner), null);
}
