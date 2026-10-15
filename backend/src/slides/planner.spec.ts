import { planDeckWithRetry, PlannerError } from './planner.service';

const VALID_JSON = JSON.stringify({
  title: 'Mitosis',
  audience_level: 'Form 2',
  theme: {
    name: 'Bio',
    head_font: 'Cambria',
    body_font: 'Calibri',
    colors: { dark: '#052E16', light: '#FFFFFF', primary: '#15803D', secondary: '#166534', accent: '#84CC16' },
  },
  slides: [
    { type: 'title', title: 'Mitosis splits one cell into two', body: [], notes: 'Opener for the class today.' },
    { type: 'concept', title: 'Chromosomes condense first', body: ['DNA coils tightly'], notes: 'Like packing a suitcase.' },
    { type: 'summary', title: 'You can now order the stages', body: ['Prophase to telophase'], notes: 'Recap and next steps.' },
  ],
});

const req = { topic: 'Mitosis', level: 'Form 2', slideCount: 3, language: 'English' };

describe('planner retry', () => {
  it('returns the first valid deck without retrying', async () => {
    const calls: unknown[][] = [];
    const deck = await planDeckWithRetry(async (m) => {
      calls.push(m);
      return { choices: [{ message: { content: VALID_JSON } }] };
    }, req, 4000);
    expect(deck.title).toBe('Mitosis');
    expect(calls).toHaveLength(1);
  });

  it('retries once with validation errors and returns the fixed deck', async () => {
    const seen: string[] = [];
    const deck = await planDeckWithRetry(async (m) => {
      const text = JSON.stringify(m);
      seen.push(text);
      if (seen.length === 1) return { choices: [{ message: { content: 'not json at all' } }] };
      return { choices: [{ message: { content: VALID_JSON } }] };
    }, req, 4000);
    expect(deck.title).toBe('Mitosis');
    expect(seen).toHaveLength(2);
    expect(seen[1]).toMatch(/No JSON object/);
  });

  it('throws PlannerError after two failures', async () => {
    await expect(
      planDeckWithRetry(async () => ({ choices: [{ message: { content: 'nope' } }] }), req, 4000),
    ).rejects.toBeInstanceOf(PlannerError);
  });
});
