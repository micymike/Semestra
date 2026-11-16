jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));

import { splitDisplaySegments, extractDisplayMath } from '@/lib/math-display';
import { buildKatexDocument } from '@/lib/katex-webview';

describe('splitDisplaySegments', () => {
  it('splits prose and display blocks in order', () => {
    const segs = splitDisplaySegments(
      extractDisplayMath('Intro line.\n\n$$\\frac{a}{b}$$\n\nMiddle.\n\n\\[x^2\\]\n\nTail.'),
    );
    const kinds = segs.map((s) => s.type);
    expect(kinds).toEqual(['text', 'math', 'text', 'math', 'text']);
    expect(segs[1]).toMatchObject({ type: 'math', tex: '\\frac{a}{b}' });
  });

  it('returns a single text segment when there is no display math', () => {
    const segs = splitDisplaySegments(extractDisplayMath('Just $x^2$ inline.'));
    expect(segs).toHaveLength(1);
    expect(segs[0].type).toBe('text');
  });
});

describe('buildKatexDocument', () => {
  it('produces a self-contained doc with theme color and KaTeX CSS', async () => {
    const html = await buildKatexDocument('<span class="katex">x</span>', {
      color: '#123456',
      fontSize: 18,
    });
    expect(html).toContain('.katex');
    expect(html).toContain('#123456');
    expect(html).toContain('font-size:18px');
    expect(html).toContain('postMessage');
  });
});
