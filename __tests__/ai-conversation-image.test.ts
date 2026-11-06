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

function messageChain(singleResult: any) {
  const single = jest.fn().mockResolvedValue(singleResult);
  const select = jest.fn().mockReturnValue({ single });
  const insert = jest.fn().mockReturnValue({ select });
  return { insert, select, single };
}

function convoTouchChain() {
  return { update: jest.fn().mockReturnValue({ eq: jest.fn().mockResolvedValue({}) }) };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockedGetSession.mockResolvedValue({ data: { session: { user: { id: 'u1' } } } });
});

describe('AIConversationService.saveMessage image_url', () => {
  it('saves image_url with the message', async () => {
    const msg = messageChain({ data: { id: 'm1' }, error: null });
    mockedFrom.mockImplementation((table: string) =>
      table === 'ai_messages' ? { insert: msg.insert } : convoTouchChain(),
    );

    const id = await AIConversationService.saveMessage('c1', 'user', 'hi', 'https://cdn/x.jpg');

    expect(id).toBe('m1');
    expect(msg.insert).toHaveBeenCalledTimes(1);
    expect(msg.insert.mock.calls[0][0]).toMatchObject({ image_url: 'https://cdn/x.jpg', content: 'hi' });
  });

  it('retries without image_url on unmigrated DBs', async () => {
    const seen: any[] = [];
    const capturing = (singleResult: any) => {
      const single = jest.fn().mockResolvedValue(singleResult);
      const select = jest.fn().mockReturnValue({ single });
      // Snapshot: the service mutates the row object between attempts.
      const insert = jest.fn().mockImplementation((row: any) => {
        seen.push({ ...row });
        return { select };
      });
      return { insert };
    };
    const first = capturing({ data: null, error: { message: 'column "image_url" does not exist' } });
    const second = capturing({ data: { id: 'm2' }, error: null });
    let calls = 0;
    mockedFrom.mockImplementation((table: string) => {
      if (table !== 'ai_messages') return convoTouchChain();
      calls += 1;
      return calls === 1 ? first : second;
    });

    const id = await AIConversationService.saveMessage('c1', 'user', 'hi', 'https://cdn/x.jpg');

    expect(id).toBe('m2');
    expect(seen).toHaveLength(2);
    expect(seen[0]).toHaveProperty('image_url', 'https://cdn/x.jpg');
    expect(seen[1]).not.toHaveProperty('image_url');
  });

  it('omits image_url for text-only messages', async () => {
    const msg = messageChain({ data: { id: 'm3' }, error: null });
    mockedFrom.mockImplementation((table: string) =>
      table === 'ai_messages' ? { insert: msg.insert } : convoTouchChain(),
    );

    await AIConversationService.saveMessage('c1', 'user', 'hello');

    expect(msg.insert).toHaveBeenCalledTimes(1);
    expect(msg.insert.mock.calls[0][0]).not.toHaveProperty('image_url');
  });
});
