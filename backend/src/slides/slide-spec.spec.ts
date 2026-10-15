import { validateDeckSpec, extractJsonObject, clampSlideCount } from './slide-spec';

const VALID_DECK = {
  title: 'Photosynthesis Basics',
  audience_level: 'Form 2',
  theme: {
    name: 'Bio Green',
    head_font: 'Cambria',
    body_font: 'Calibri',
    colors: { dark: '#052E16', light: '#FFFFFF', primary: '#15803D', secondary: '#166534', accent: '#84CC16' },
  },
  slides: [
    { type: 'title', title: 'Photosynthesis feeds the world', body: [], visual: { kind: 'icon', spec: { name: 'leaf' } }, notes: 'Today we answer how plants make food from sunlight.' },
    { type: 'objectives', title: 'You will be able to explain the equation', body: ['State the word equation', 'Name the raw materials'], notes: 'Two goals keep us focused.' },
    { type: 'concept', title: 'Chlorophyll traps light energy', body: ['Green pigment in leaves', 'Found in chloroplasts'], notes: 'Like a solar panel on a maize leaf.' },
  ],
};

describe('slide-spec validation', () => {
  it('accepts a valid deck', () => {
    const res = validateDeckSpec(JSON.stringify(VALID_DECK));
    expect(res.ok).toBe(true);
    expect(res.deck?.slides).toHaveLength(3);
  });

  it('extracts JSON from fenced/prose output', () => {
    const res = validateDeckSpec(`Here is your deck:\n\`\`\`json\n${JSON.stringify(VALID_DECK)}\n\`\`\`\nGood luck!`);
    expect(res.ok).toBe(true);
  });

  it('rejects bad hex colors with a usable error', () => {
    const bad = JSON.parse(JSON.stringify(VALID_DECK));
    bad.theme.colors.primary = 'green';
    const res = validateDeckSpec(JSON.stringify(bad));
    expect(res.ok).toBe(false);
    expect(res.errors.join(' ')).toMatch(/primary/);
  });

  it('rejects too few slides and missing titles', () => {
    const bad = { ...VALID_DECK, slides: VALID_DECK.slides.slice(0, 2) };
    expect(validateDeckSpec(JSON.stringify(bad)).ok).toBe(false);
    const noTitle: any = JSON.parse(JSON.stringify(VALID_DECK));
    delete noTitle.title;
    expect(validateDeckSpec(JSON.stringify(noTitle)).ok).toBe(false);
  });

  it('rejects garbage with a no-JSON error', () => {
    const res = validateDeckSpec('Sorry, I cannot do that.');
    expect(res.ok).toBe(false);
    expect(res.errors[0]).toMatch(/No JSON object/);
  });

  it('extractJsonObject handles nested braces in strings', () => {
    expect(extractJsonObject('prefix {"a": "x { y }"} suffix')).toBe('{"a": "x { y }"}');
    expect(extractJsonObject('no braces')).toBeNull();
  });

  it('clamps slide counts', () => {
    expect(clampSlideCount(10, 3, 12)).toBe(10);
    expect(clampSlideCount(99, 3, 12)).toBe(12);
    expect(clampSlideCount(1, 3, 12)).toBe(3);
    expect(clampSlideCount(NaN, 3, 12)).toBe(3);
  });
});
