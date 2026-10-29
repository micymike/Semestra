import { deriveStudyTopic } from '@/lib/study-session';

jest.mock('@/lib/storage', () => ({
  storage: {
    getData: jest.fn(async () => null),
    saveData: jest.fn(async () => {}),
  },
}));

describe('deriveStudyTopic', () => {
  it('strips request scaffolding from the name', () => {
    expect(deriveStudyTopic("Let's study linear algebra 2").name).toBe('linear algebra 2');
    expect(deriveStudyTopic('teach me mitosis').name).toBe('mitosis');
    expect(deriveStudyTopic('hello, can you walk me through osmosis?').name).toBe('osmosis?');
  });

  it('produces stable ids across phrasings', () => {
    const a = deriveStudyTopic('teach me linear algebra');
    const b = deriveStudyTopic("let's study linear algebra!");
    expect(a.id).toBe(b.id);
    expect(a.id).toBe('linear-algebra');
  });

  it('builds punctuation-free ids capped at 60 chars', () => {
    const { id } = deriveStudyTopic("Newton's laws: action & reaction (part 1/2)?");
    expect(id).toMatch(/^[a-z0-9-]+$/);
    expect(id.length).toBeLessThanOrEqual(60);
    const long = deriveStudyTopic(`study ${'x'.repeat(200)}`);
    expect(long.id.length).toBeLessThanOrEqual(60);
    expect(long.name.length).toBeLessThanOrEqual(80);
  });

  it('falls back for empty input', () => {
    expect(deriveStudyTopic('')).toEqual({ id: 'general-study', name: 'General study' });
    expect(deriveStudyTopic('   ')).toEqual({ id: 'general-study', name: 'General study' });
  });
});
