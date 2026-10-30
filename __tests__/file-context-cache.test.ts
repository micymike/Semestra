import {
  clearFileTextCache,
  getCachedFileText,
  setCachedFileText,
} from '@/lib/file-context';

jest.mock('@/lib/enhanced-ai-context.service', () => ({ enhancedAIContext: {} }));
jest.mock('@/lib/vault-ai-context.service', () => ({ vaultAIContext: {} }));
jest.mock('@/lib/supabase-client', () => ({ supabase: {} }));

beforeEach(() => {
  clearFileTextCache();
});

describe('file text cache', () => {
  it('round-trips cached extracts', () => {
    expect(getCachedFileText('missing')).toBeNull();
    setCachedFileText('f1', 'chapter one text');
    expect(getCachedFileText('f1')).toBe('chapter one text');
  });

  it('evicts the oldest entry past capacity', () => {
    for (let i = 0; i < 25; i++) {
      setCachedFileText(`f${i}`, `text ${i}`);
    }
    expect(getCachedFileText('f0')).toBeNull();
    expect(getCachedFileText('f24')).toBe('text 24');
  });

  it('expires entries after the TTL', () => {
    const now = Date.now();
    jest.spyOn(Date, 'now').mockReturnValue(now);
    setCachedFileText('f1', 'text');
    jest.spyOn(Date, 'now').mockReturnValue(now + 11 * 60 * 1000);
    expect(getCachedFileText('f1')).toBeNull();
    (Date.now as jest.Mock).mockRestore();
  });
});
