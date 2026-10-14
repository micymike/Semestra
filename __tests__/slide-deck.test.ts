import {
  parseSlideDeck,
  parseSlideSegments,
  parseSlideCount,
  sanitizeDeck,
  stripSlideCount,
  extractDeckTopic,
} from '@/lib/slide-deck';

const deckJson = (slides: any[]) =>
  '```slides\n' + JSON.stringify({ title: 'T', slides }) + '\n```';

const bulletSlide = (title: string) => ({
  layout: 'bullets',
  title,
  bullets: ['a', 'b'],
  notes: 'say this',
});

describe('slide-deck protocol', () => {
  it('parses a fenced deck block', () => {
    const text = `Here is your deck:\n${deckJson([
      bulletSlide('One'),
      bulletSlide('Two'),
      bulletSlide('Three'),
    ])}\nGood luck!`;
    const deck = parseSlideDeck(text);
    expect(deck).not.toBeNull();
    expect(deck!.title).toBe('T');
    expect(deck!.slides).toHaveLength(3);
  });

  it('rejects decks with too few slides', () => {
    expect(parseSlideDeck(deckJson([bulletSlide('Only')]))).toBeNull();
  });

  it('clamps slides and bullets, drops untitled slides', () => {
    const slides = [
      ...Array.from({ length: 20 }, (_, i) => ({
        layout: 'bullets',
        title: `S${i}`,
        bullets: ['1', '2', '3', '4', '5', '6', '7', '8'],
      })),
      { layout: 'bullets', bullets: ['no title here'] },
    ];
    const deck = sanitizeDeck({ title: 'Big', slides });
    expect(deck!.slides).toHaveLength(12);
    expect(deck!.slides[0].bullets).toHaveLength(6);
  });

  it('falls back to raw JSON spans', () => {
    const raw = JSON.stringify({
      title: 'Raw',
      slides: [bulletSlide('A'), bulletSlide('B'), bulletSlide('C')],
    });
    expect(parseSlideDeck(`prefix ${raw} suffix`)?.title).toBe('Raw');
  });

  it('splits chat text into text/slides segments', () => {
    const text = `Intro line\n${deckJson([
      bulletSlide('One'),
      bulletSlide('Two'),
      bulletSlide('Three'),
    ])}\nOutro line`;
    const segs = parseSlideSegments(text);
    expect(segs).not.toBeNull();
    expect(segs!.map((s) => s.type)).toEqual(['text', 'slides', 'text']);
  });

  it('returns null when there is no deck block', () => {
    expect(parseSlideSegments('just a normal reply')).toBeNull();
    expect(parseSlideDeck('no json here')).toBeNull();
  });

  it('parses slide counts with clamping', () => {
    expect(parseSlideCount('make me 8 slides about mitosis')).toBe(8);
    expect(parseSlideCount('a 20-slide deck please')).toBe(12);
    expect(parseSlideCount('slides about photosynthesis')).toBe(6);
  });

  it('strips slide-count scaffolding from topics', () => {
    expect(stripSlideCount('make me 8 slides about mitosis')).toContain('mitosis');
    expect(stripSlideCount('make me 8 slides about mitosis')).not.toContain('8 slides');
  });

  it('extracts clean deck topics', () => {
    expect(extractDeckTopic('make me 8 slides about mitosis')).toBe('mitosis');
    expect(extractDeckTopic('create a PowerPoint on photosynthesis')).toBe('photosynthesis');
    expect(extractDeckTopic('slides')).toBe('slides');
  });
});
