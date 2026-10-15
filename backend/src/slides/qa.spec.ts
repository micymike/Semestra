import { autoFixSpec, runQaLoop, validateOoxml } from './qa';
import { renderDeckToBuffer } from './renderer/deck-renderer';
import type { DeckSpec } from './slide-spec';

function deckWithLongSlide(): DeckSpec {
  return {
    title: 'Overflow Deck',
    audience_level: 'Form 2',
    theme: {
      name: 'T', head_font: 'Cambria', body_font: 'Calibri',
      colors: { dark: '#111111', light: '#FFFFFF', primary: '#1D4ED8', secondary: '#1E3A8A', accent: '#F59E0B' },
    },
    slides: [
      { type: 'title', title: 'Overflow deck cover slide', body: [], notes: 'Opener for the test class today.' },
      {
        type: 'concept',
        title: 'An overloaded concept slide',
        body: [
          'First point about the topic at hand today extra',
          'Second point about the topic at hand today extra',
          'Third point about the topic at hand today extra',
          'Fourth point about the topic at hand today extra',
          'Fifth point about the topic at hand today extra',
        ],
        notes: 'Lots to say here in the spoken notes.',
      },
      { type: 'summary', title: 'Recap of the overloaded deck', body: ['Done'], notes: 'Closing recap for the class.' },
    ],
  };
}

describe('qa module', () => {
  it('autoFixSpec splits an overloaded slide', () => {
    const { deck, changed } = autoFixSpec(deckWithLongSlide(), [
      { slideIndex: 1, kind: 'overflow', detail: 'text runs off the bottom' },
    ]);
    expect(deck.slides.length).toBe(4);
    expect(deck.slides[2].title).toMatch(/\(cont\.\)/);
    expect(changed).toContain(1);
  });

  it('autoFixSpec trims an overlong bullet for margin issues', () => {
    const { deck, changed } = autoFixSpec(deckWithLongSlide(), [
      { slideIndex: 1, kind: 'small_margins', detail: 'tight' },
    ]);
    expect(deck.slides.length).toBe(3);
    expect(changed).toContain(1);
    // One fix pass trims the single longest bullet to 8 words.
    expect(deck.slides[1].body[0].split(/\s+/).length).toBeLessThanOrEqual(8);
  });

  it('runQaLoop ships clean decks with zero iterations', async () => {
    const deck = deckWithLongSlide();
    const result = await runQaLoop(
      {
        render: async (d) => (await renderDeckToBuffer(d, 'Overflow')).buffer,
        validate: validateOoxml,
        renderImages: async () => ({ skipped: false, images: ['s1.jpg', 's2.jpg', 's3.jpg'] }),
        vision: async () => [],
        maxIterations: 2,
      },
      deck,
    );
    expect(result.iterations).toBe(0);
    expect(result.visualChecked).toBe(true);
    expect(result.issues).toHaveLength(0);
    expect(result.slideCount).toBe(3);
  });

  it('runQaLoop fixes overflow then ships, respecting max iterations', async () => {
    let renders = 0;
    const deck = deckWithLongSlide();
    const result = await runQaLoop(
      {
        render: async (d) => {
          renders += 1;
          return (await renderDeckToBuffer(d, 'Overflow')).buffer;
        },
        validate: validateOoxml,
        renderImages: async () => ({ skipped: false, images: ['s1.jpg', 's2.jpg', 's3.jpg'] }),
        // Always dirty on the overloaded concept slide (index 1): the loop
        // must stop at maxIterations and ship anyway.
        vision: async (img) => (img === 's2.jpg' ? ['overflow'] : []),
        maxIterations: 2,
      },
      deck,
    );
    expect(result.iterations).toBe(2);
    expect(renders).toBe(3);
    expect(result.visualChecked).toBe(true);
    expect(result.buffer.length).toBeGreaterThan(1000);
  });

  it('runQaLoop ships after structural QA when rendering is unavailable', async () => {
    const deck = deckWithLongSlide();
    const result = await runQaLoop(
      {
        render: async (d) => (await renderDeckToBuffer(d, 'Overflow')).buffer,
        validate: validateOoxml,
        renderImages: async () => ({ skipped: true, images: [], reason: 'no binaries' }),
        vision: async () => {
          throw new Error('should not be called');
        },
        maxIterations: 2,
      },
      deck,
    );
    expect(result.visualChecked).toBe(false);
    expect(result.iterations).toBe(0);
  });
});
