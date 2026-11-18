jest.mock('@/lib/supabase-client', () => ({
  supabase: {
    auth: { getSession: jest.fn() },
    from: jest.fn(),
  },
}));

import { supabase } from '@/lib/supabase-client';
import { AIConversationService } from '@/lib/ai-conversation-service';

const mockedFrom = supabase.from as unknown as jest.Mock;
const mockedGetSession = supabase.auth.getSession as unknown as jest.Mock;

function messageChain(singleResult: any, seen: any[]) {
  const single = jest.fn().mockResolvedValue(singleResult);
  const select = jest.fn().mockReturnValue({ single });
  // Snapshot: the service mutates the row object between attempts.
  const insert = jest.fn().mockImplementation((row: any) => {
    const snap: any = { ...row };
    if (Array.isArray(snap.sources)) snap.sources = [...snap.sources];
    seen.push(snap);
    return { select };
  });
  return { insert };
}

function convoTouchChain() {
  return { update: jest.fn().mockReturnValue({ eq: jest.fn().mockResolvedValue({}) }) };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockedGetSession.mockResolvedValue({ data: { session: { user: { id: 'u1' } } } });
});

describe('AIConversationService.saveMessage sources', () => {
  const sources = [{ id: 'm1', title: 'Bio Ch.3', excerpt: 'cells…', via: 'mention' as const }];

  it('persists consulted note sources with the AI message', async () => {
    const seen: any[] = [];
    const msg = messageChain({ data: { id: 'a1' }, error: null }, seen);
    mockedFrom.mockImplementation((table: string) =>
      table === 'ai_messages' ? { insert: msg.insert } : convoTouchChain(),
    );

    const id = await AIConversationService.saveMessage('c1', 'ai', 'answer', null, sources);

    expect(id).toBe('a1');
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ sources, content: 'answer' });
    expect(seen[0]).not.toHaveProperty('image_url');
  });

  it('omits sources for answers with no consulted notes', async () => {
    const seen: any[] = [];
    const msg = messageChain({ data: { id: 'a2' }, error: null }, seen);
    mockedFrom.mockImplementation((table: string) =>
      table === 'ai_messages' ? { insert: msg.insert } : convoTouchChain(),
    );

    await AIConversationService.saveMessage('c1', 'ai', 'plain answer');

    expect(seen).toHaveLength(1);
    expect(seen[0]).not.toHaveProperty('sources');
  });

  it('retries without sources on unmigrated DBs', async () => {
    const seen: any[] = [];
    const first = messageChain({ data: null, error: { message: 'column "sources" does not exist' } }, seen);
    const second = messageChain({ data: { id: 'a3' }, error: null }, seen);
    let calls = 0;
    mockedFrom.mockImplementation((table: string) => {
      if (table !== 'ai_messages') return convoTouchChain();
      calls += 1;
      return calls === 1 ? first : second;
    });

    const id = await AIConversationService.saveMessage('c1', 'ai', 'answer', null, sources);

    expect(id).toBe('a3');
    expect(seen).toHaveLength(2);
    expect(seen[0]).toHaveProperty('sources');
    expect(seen[1]).not.toHaveProperty('sources');
  });
});
