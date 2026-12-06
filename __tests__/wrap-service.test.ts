jest.mock('@/lib/supabase-client', () => ({ supabase: { auth: { getSession: jest.fn() } } }));
jest.mock('@/lib/storage', () => ({ storage: { saveRawData: jest.fn(), getRawData: jest.fn() } }));
import { supabase } from '@/lib/supabase-client';
import { storage } from '@/lib/storage';
import { fetchWrapImage, forgetWrap, isWrapSnapshot, loadWrap, pngDataUri, resolveWrapBackend } from '@/lib/wrap-service';
import { BACKEND_URL } from '@/lib/api-config';
import { buildWrap } from '../backend/src/wrap/wrap-story';

const session = supabase.auth.getSession as jest.Mock;
const save = storage.saveRawData as jest.Mock;
const read = storage.getRawData as jest.Mock;
const mockFetch = jest.fn();
global.fetch = mockFetch;
const snapshot = {
  year: 2026, version: 1, id: 'wrap-id', generatedAt: '2026-12-05T09:00:00.000Z', variant: 'mini', persona: null,
  period: { start: '2025-12-31T21:00:00.000Z', end: '2026-12-05T09:00:00.000Z', timeZone: 'Africa/Nairobi', preview: true },
  facts: [{ id: 'notes', value: 2, label: 'notes saved in your collection' }], unavailableSources: [],
  cards: [{ id: 'opening', eyebrow: 'YOUR YEAR SO FAR', headline: 'Your year of showing up.', body: 'Your story.', accent: 'teal' }, { id: 'next', eyebrow: 'NEXT', headline: 'Next chapter.', body: 'Your choice.', accent: 'teal' }],
};
function signIn(id = 'owner') { session.mockResolvedValue({ data: { session: { access_token: 'secret-token', user: { id } } } }); }
beforeEach(() => { jest.clearAllMocks(); jest.useFakeTimers().setSystemTime(new Date('2026-12-05T10:00:00Z')); signIn(); read.mockResolvedValue(null); save.mockResolvedValue(undefined); delete process.env.EXPO_PUBLIC_WRAP_BACKEND_URL; });
afterEach(() => jest.useRealTimers());

describe('Wrap routing and client safety', () => {
  it.each(['localhost', '127.0.0.1', '[::1]', '::1'])('routes local web %s to the local backend', (host) => expect(resolveWrapBackend('web', host)).toBe('http://localhost:3001'));
  it.each([['web', 'app.semestra.co.ke'], ['web', '192.168.1.2'], ['android', 'localhost'], ['ios', undefined]])('keeps %s %s on production', (platform, host) => expect(resolveWrapBackend(platform, host)).toBe(BACKEND_URL));
  it('supports an explicit backend override without a double slash', () => { process.env.EXPO_PUBLIC_WRAP_BACKEND_URL = 'http://10.0.2.2:3001/'; expect(resolveWrapBackend('android')).toBe('http://10.0.2.2:3001'); });
  it('sends the bearer token and caches only a validated owner-scoped snapshot', async () => {
    mockFetch.mockResolvedValue({ ok: true, json: async () => snapshot });
    expect(await loadWrap('owner')).toEqual({ snapshot, offline: false });
    expect(mockFetch).toHaveBeenCalledWith(expect.stringContaining('/wrap/2026'), expect.objectContaining({ headers: { Authorization: 'Bearer secret-token' }, method: 'GET' }));
    expect(save).toHaveBeenCalledWith(expect.stringContaining(':owner'), snapshot);
    expect(JSON.stringify(save.mock.calls)).not.toContain('secret-token');
  });
  it('never reads another owner’s cache or fetches under their session', async () => {
    signIn('different-user');
    await expect(loadWrap('owner')).rejects.toThrow('Please sign in again');
    expect(mockFetch).not.toHaveBeenCalled(); expect(read).not.toHaveBeenCalled();
  });
  it('rejects account changes while a request is in flight', async () => {
    mockFetch.mockImplementation(async () => { signIn('new-owner'); return { ok: true, json: async () => snapshot }; });
    await expect(loadWrap('owner')).rejects.toThrow('Please sign in again');
    expect(save).not.toHaveBeenCalled(); expect(read).not.toHaveBeenCalled();
  });
  it('recovers from a network outage using a recent owner-bound saved copy', async () => {
    mockFetch.mockRejectedValue(new Error('internal upstream error'));
    read.mockResolvedValue(snapshot);
    expect(await loadWrap('owner')).toEqual({ snapshot, offline: true });
    expect(read).toHaveBeenCalledWith(expect.stringContaining(':owner'));
  });
  it.each([401, 403, 404])('does not bypass HTTP %s with an offline snapshot', async (status) => {
    mockFetch.mockResolvedValue({ ok: false, status }); read.mockResolvedValue(snapshot);
    await expect(loadWrap('owner')).rejects.toThrow(); expect(read).not.toHaveBeenCalled();
  });
  it('rejects stale offline history and hides internal network errors', async () => {
    mockFetch.mockRejectedValue(new Error('SQL secret'));
    read.mockResolvedValue({ ...snapshot, generatedAt: '2026-11-01T00:00:00Z' });
    await expect(loadWrap('owner')).rejects.toThrow('Your Wrap is taking a little longer');
  });
  it('does not turn a previous-year preview into a finalized report offline', async () => {
    jest.setSystemTime(new Date('2027-01-01T00:00:00Z'));
    mockFetch.mockRejectedValue(new Error('offline'));
    read.mockResolvedValue({ ...snapshot, generatedAt: '2026-12-31T12:00:00Z' });
    await expect(loadWrap('owner')).rejects.toThrow('Your Wrap is taking a little longer');
  });
  it('rejects malformed API payloads before caching them', async () => {
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ error: 'secret' }) });
    await expect(loadWrap('owner')).rejects.toThrow('Your Wrap is taking a little longer'); expect(save).not.toHaveBeenCalled();
  });
  it('validates snapshot shape and never treats arbitrary JSON as a story', () => {
    expect(isWrapSnapshot(buildWrap({ visits: { count: 5, firstAt: null }, messages: { count: 12, firstAt: null }, notes: { count: 3, firstAt: null }, podcasts: { count: 2, firstAt: null } }, new Date('2026-12-05T09:00:00Z')))).toBe(true);
    expect(isWrapSnapshot(snapshot)).toBe(true);
    expect(isWrapSnapshot({ ...snapshot, facts: [{ id: 'notes', value: -3 }] })).toBe(false);
    expect(isWrapSnapshot({ ...snapshot, cards: [] })).toBe(false);
    expect(isWrapSnapshot({ ...snapshot, period: null })).toBe(false);
    expect(isWrapSnapshot({ ...snapshot, cards: [{ ...snapshot.cards[0], value: {} }, snapshot.cards[1]] })).toBe(false);
    expect(isWrapSnapshot({ ...snapshot, unavailableSources: ['private-secret'] })).toBe(false);
  });
  it('fetches private PNG bytes using POST for the selected format', async () => {
    const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
    mockFetch.mockResolvedValue({ ok: true, headers: { get: () => 'image/png' }, arrayBuffer: async () => bytes.buffer });
    expect(await fetchWrapImage('owner', 'square')).toEqual(bytes);
    expect(mockFetch).toHaveBeenCalledWith(expect.stringContaining('/share?format=square'), expect.objectContaining({ method: 'POST' }));
  });
  it('rejects non-image responses rather than exporting error text', async () => {
    mockFetch.mockResolvedValue({ ok: true, headers: { get: () => 'text/html' } });
    await expect(fetchWrapImage('owner', 'portrait')).rejects.toThrow('Please try sharing again');
  });
  it.each([[[], ''], [[1], 'AQ=='], [[1, 2], 'AQI='], [[1, 2, 3], 'AQID']])('encodes PNG previews with portable base64', (bytes, encoded) => expect(pngDataUri(new Uint8Array(bytes as number[]))).toBe('data:image/png;base64,' + encoded));
  it('clears server and local owner cache without deleting study history', async () => {
    mockFetch.mockResolvedValue({ ok: true });
    await forgetWrap('owner');
    expect(mockFetch).toHaveBeenCalledWith(expect.stringContaining('/wrap/2026'), expect.objectContaining({ method: 'DELETE' }));
    expect(save).toHaveBeenCalledWith(expect.stringContaining(':owner'), null);
  });
});
