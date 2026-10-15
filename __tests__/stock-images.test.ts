import { searchStockImage, resolveDeckImages } from '@/lib/stock-images';
import type { SlideDeck } from '@/lib/slide-deck';

const realFetch = global.fetch;

function mockFetchOnce(payload: unknown, ok = true) {
  (global as any).fetch = jest.fn().mockResolvedValueOnce({
    ok,
    json: () => Promise.resolve(payload),
  });
}

afterEach(() => {
  (global as any).fetch = realFetch;
});

const deckOf = (queries: (string | undefined)[]): SlideDeck => ({
  title: 'D',
  slides: queries.map((q, i) => ({
    layout: i === 0 ? ('title' as const) : ('bullets' as const),
    title: `S${i}`,
    bullets: ['x'],
    ...(q ? { imageQuery: q } : {}),
  })),
});

describe('stock-images', () => {
  it('resolves the first https result with credit', async () => {
    mockFetchOnce({
      results: [
        { url: 'https://live.staticflickr.com/x.jpg', title: 'Night desk', creator: 'sam' },
      ],
    });
    const photo = await searchStockImage('student desk night lamp');
    expect(photo?.url).toBe('https://live.staticflickr.com/x.jpg');
    expect(photo?.credit).toContain('sam');
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('skips non-https results and returns null when empty', async () => {
    mockFetchOnce({ results: [{ url: 'http://insecure/x.jpg' }] });
    expect(await searchStockImage('x')).toBeNull();
    mockFetchOnce({ results: [] });
    expect(await searchStockImage('y')).toBeNull();
  });

  it('returns null on HTTP errors and network failure', async () => {
    mockFetchOnce({}, false);
    expect(await searchStockImage('x')).toBeNull();
    (global as any).fetch = jest.fn().mockRejectedValueOnce(new Error('down'));
    expect(await searchStockImage('y')).toBeNull();
  });

  it('attaches photos to title + content slides, capped', async () => {
    (global as any).fetch = jest.fn().mockImplementation((url: string) =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ results: [{ url: `https://img.test/${encodeURIComponent(url)}.jpg` }] }),
      }),
    );
    const deck = deckOf(['q0', 'q1', 'q2', 'q3', 'q4']);
    await resolveDeckImages(deck, 3);
    const withImg = deck.slides.filter((s) => s.image);
    expect(withImg).toHaveLength(3);
    expect(deck.slides[0].image).toBeDefined();
    expect(global.fetch).toHaveBeenCalledTimes(3);
  });

  it('leaves existing images alone and never throws', async () => {
    (global as any).fetch = jest.fn().mockRejectedValue(new Error('down'));
    const deck = deckOf(['q0']);
    deck.slides[0].image = { url: 'https://img.test/keep.jpg', alt: 'keep' };
    await expect(resolveDeckImages(deck)).resolves.toBeUndefined();
    expect(deck.slides[0].image?.url).toBe('https://img.test/keep.jpg');
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
