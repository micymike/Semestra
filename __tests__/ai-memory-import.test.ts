jest.mock('@/lib/storage', () => ({ storage: {} }));
jest.mock('@/lib/supabase-client', () => ({ supabase: {} }));

import { IMPORT_PROMPT, parseImportedProfile } from '@/lib/ai-memory-import';

describe('AI memory import communication vibe', () => {
  it('asks the source AI to report humor and emoji preferences without guessing', () => {
    expect(IMPORT_PROMPT).toContain('VIBE & HUMOR:');
    expect(IMPORT_PROMPT).toContain('say "not specified" rather than guessing');
  });

  it('preserves the imported vibe as a tutor personality preference', () => {
    const parsed = parseImportedProfile(`
---START PROFILE---
MY NAME: Mkuu
PERSONALITY: cheerful
COMMUNICATION STYLE: detailed examples
VIBE & HUMOR: playful, gently sassy, occasional jokes, a few emojis
PREFERRED TONE: encouraging
LEARNING PREFERENCES: step by step
---END PROFILE---
`);

    expect(parsed?.persona).toContain('Vibe and humor preference: playful, gently sassy, occasional jokes, a few emojis');
    expect(parsed?.persona).toContain('Tone: encouraging');
  });
});
