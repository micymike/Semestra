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
    expect(deck!.slides[0].bullets).toHaveLength(5);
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

  it('accepts stats and steps layouts', () => {
    const deck = sanitizeDeck({
      title: 'Mixed',
      slides: [
        bulletSlide('A'),
        bulletSlide('B'),
        {
          layout: 'stats',
          title: 'Numbers',
          stats: [
            { value: '3.8B', label: 'years old' },
            { value: '8.7M', label: 'species' },
          ],
        },
        {
          layout: 'steps',
          title: 'Process',
          steps: [
            { title: 'One', desc: 'first' },
            { title: 'Two', desc: 'second' },
          ],
        },
      ],
    });
    expect(deck!.slides).toHaveLength(4);
    expect(deck!.slides[2].stats).toHaveLength(2);
    expect(deck!.slides[3].steps).toHaveLength(2);
  });

  it('rejects stats with fewer than 2 items', () => {
    const deck = sanitizeDeck({
      title: 'Bad',
      slides: [
        bulletSlide('A'),
        bulletSlide('B'),
        bulletSlide('C'),
        { layout: 'stats', title: 'Lonely', stats: [{ value: '1', label: 'one' }] },
      ],
    });
    expect(deck!.slides).toHaveLength(3);
  });

  it('keeps highlight, align, eyebrow, and theme', () => {
    const deck = sanitizeDeck({
      title: 'Themed',
      theme: { mode: 'dark', accent: '#10B981' },
      slides: [
        { layout: 'title', title: 'Welcome to Semestra', highlight: 'Semestra', align: 'center', eyebrow: 'Pitch deck' },
        bulletSlide('B'),
        bulletSlide('C'),
      ],
    });
    expect(deck!.theme).toEqual({ mode: 'dark', accent: '#10B981' });
    expect(deck!.slides[0].highlight).toBe('Semestra');
    expect(deck!.slides[0].align).toBe('center');
    expect(deck!.slides[0].eyebrow).toBe('Pitch deck');
  });

  it('drops invalid align and theme values', () => {
    const deck = sanitizeDeck({
      title: 'T',
      theme: { mode: 'neon', accent: 'not-a-color' },
      slides: [
        { layout: 'bullets', title: 'A', bullets: ['x'], align: 'justify' },
        bulletSlide('B'),
        bulletSlide('C'),
      ],
    });
    expect(deck!.theme).toBeUndefined();
    expect(deck!.slides[0].align).toBeUndefined();
  });
});
