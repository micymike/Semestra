import { buildDeckPptxBytes } from '@/lib/slide-pptx';
import { buildDocxBytes } from '@/lib/docx-export';
import type { SlideDeck } from '@/lib/slide-deck';

// NOTE: run with NODE_OPTIONS=--experimental-vm-modules — pptxgenjs uses an
// internal dynamic import() that stock jest CJS rejects. (App runtime is
// unaffected: Metro bundles it normally.)

const deck: SlideDeck = {
  title: 'Test Deck',
  subtitle: 'Sub',
  slides: [
    { layout: 'bullets', title: 'One Big Idea', highlight: 'Big Idea', bullets: ['a', 'b'], notes: 'say a' },
    {
      layout: 'two-column',
      title: 'Two',
      leftTitle: 'L',
      leftBullets: ['x'],
      rightTitle: 'R',
      rightBullets: ['y'],
    },
    { layout: 'quote', title: 'Q', quote: 'to be', author: 'me' },
    {
      layout: 'stats',
      title: 'Stats',
      stats: [
        { value: '3.8B', label: 'years' },
        { value: '8.7M', label: 'species' },
      ],
    },
    {
      layout: 'steps',
      title: 'Steps',
      steps: [
        { title: 'One', desc: 'first' },
        { title: 'Two', desc: 'second' },
      ],
    },
    { layout: 'section', title: 'Part 2' },
  ],
};

describe('canvas exporters', () => {
  it('builds a non-empty .pptx (ZIP magic)', async () => {
    const bytes = await buildDeckPptxBytes(deck);
    expect(bytes.length).toBeGreaterThan(2000);
    // OOXML files are ZIP archives: PK\x03\x04
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
  }, 60000);

  it('builds a themed .pptx with highlight + alignment', async () => {
    const bytes = await buildDeckPptxBytes(deck, { mode: 'dark', accent: '#10B981' });
    expect(bytes.length).toBeGreaterThan(2000);
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
  }, 60000);

  it('builds a non-empty .docx (ZIP magic)', async () => {
    const body = `# Title\n\nIntro paragraph with **bold**.\n\n## Section\n\n- one\n- two\n\n1. first\n2. second\n\n| A | B |\n|---|---|\n| 1 | 2 |\n`;
    const bytes = await buildDocxBytes('Test Doc', body);
    expect(bytes.length).toBeGreaterThan(2000);
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
  }, 60000);
});
