import { replaceMessageAt, sliceBefore } from '@/lib/chat-branch';

const msg = (role: string, content: string) => ({ role, content, timestamp: new Date(0) });

describe('chat branching (retry / edit-prompt)', () => {
  it('edit replaces the prompt and drops everything after it', () => {
    const prev = [msg('user', 'a'), msg('ai', 'b'), msg('user', 'c'), msg('ai', 'd')];
    const next = replaceMessageAt(prev, 2, 'c-edited');
    expect(next.map((m) => m.content)).toEqual(['a', 'b', 'c-edited']);
    expect(next[2].role).toBe('user');
    // original untouched
    expect(prev.map((m) => m.content)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('returns the same array for out-of-range indexes', () => {
    const prev = [msg('user', 'a')];
    expect(replaceMessageAt(prev, 5, 'x')).toBe(prev);
    expect(replaceMessageAt(prev, -1, 'x')).toBe(prev);
  });

  it('retry keeps the original user bubble and drops the stale AI reply', () => {
    const prev = [msg('user', 'hello'), msg('ai', 'stale answer')];
    // aiMessageIndex = 1 → base keeps the user message; resend skips append.
    expect(sliceBefore(prev, 1).map((m) => m.content)).toEqual(['hello']);
  });
});
