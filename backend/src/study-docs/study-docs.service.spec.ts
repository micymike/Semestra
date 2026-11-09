import { BadRequestException, NotFoundException } from '@nestjs/common';
import {
  STUDY_DOC_MAX_CHARS,
  STUDY_DOC_MIN_CHARS,
  chunkStudyText,
  StudyDocsService,
} from './study-docs.service';

/** In-memory stand-in for the Supabase query builder. */
function createFakeSupabase() {
  const docs = new Map<string, any>();
  const chunks: any[] = [];
  let seq = 0;
  const fake: any = {
    docs,
    chunks,
    rpcRows: [] as any[],
    rpc: jest.fn(async () => ({ data: fake.rpcRows, error: null })),
    from: (table: string) => query(table),
  };

  function query(table: string) {
    const st: any = { op: null, payload: null, filters: [] as Array<[string, any]> };
    const match = (r: any) => st.filters.every(([k, v]: any) => r[k] === v);
    const exec = () => {
      if (table === 'study_documents') {
        if (st.op === 'insert') {
          const row = { id: `doc-${++seq}`, created_at: new Date().toISOString(), ...st.payload };
          docs.set(row.id, row);
          return { data: row, error: null };
        }
        if (st.op === 'select') return { data: [...docs.values()].filter(match), error: null };
        if (st.op === 'update') {
          docs.forEach((r) => {
            if (match(r)) Object.assign(r, st.payload);
          });
          return { data: null, error: null };
        }
        if (st.op === 'delete') {
          for (const [k, r] of docs) if (match(r)) docs.delete(k);
          return { data: null, error: null };
        }
      }
      if (table === 'study_document_chunks' && st.op === 'insert') {
        const rows = Array.isArray(st.payload) ? st.payload : [st.payload];
        chunks.push(...rows);
        return { data: null, error: null };
      }
      return { data: null, error: null };
    };
    const run = (single: 'none' | 'single' | 'maybe') => {
      const out: any = exec();
      if (table === 'study_documents' && st.op === 'select' && single !== 'none') {
        const first = (out.data as any[])[0] ?? null;
        return { data: first, error: single === 'single' && !first ? { message: 'no rows' } : null };
      }
      return out;
    };
    const b: any = {
      insert: (p: any) => {
        st.op = 'insert';
        st.payload = p;
        return b;
      },
      select: () => {
        if (!st.op) st.op = 'select';
        return b;
      },
      update: (p: any) => {
        st.op = 'update';
        st.payload = p;
        return b;
      },
      delete: () => {
        st.op = 'delete';
        return b;
      },
      eq: (k: string, v: any) => {
        st.filters.push([k, v]);
        return b;
      },
      order: () => b,
      limit: () => b,
      single: async () => run('single'),
      maybeSingle: async () => run('maybe'),
      then: (res: any, rej: any) => Promise.resolve(run('none')).then(res, rej),
    };
    return b;
  }
  return fake;
}

const VEC = new Array(8).fill(0.1);

function buildService(fake: any, overrides: Record<string, jest.Mock> = {}) {
  const extraction = { extractTextOnly: overrides.extractTextOnly ?? jest.fn() };
  const embeddings = {
    generateEmbedding: overrides.generateEmbedding ?? jest.fn(async () => VEC),
    generateBatchEmbeddings:
      overrides.generateBatchEmbeddings ?? jest.fn(async (texts: string[]) => texts.map(() => VEC)),
  };
  const gateway = { complete: overrides.complete ?? jest.fn() };
  const supabase = { getClient: () => fake };
  const service = new StudyDocsService(supabase as any, embeddings as any, extraction as any, gateway as any);
  return { service, extraction, embeddings, gateway };
}

async function waitForReady(fake: any, id: string, timeoutMs = 5000): Promise<any> {
  const start = Date.now();
  for (;;) {
    const row = fake.docs.get(id);
    if (row && row.status !== 'processing') return row;
    if (Date.now() - start > timeoutMs) throw new Error(`timed out waiting for ${id} to embed`);
    await new Promise((r) => setTimeout(r, 25));
  }
}

const LONG_TEXT = 'Photosynthesis converts light to chemical energy. '.repeat(60);

describe('chunkStudyText', () => {
  it('keeps short text in one chunk', () => {
    expect(chunkStudyText('a'.repeat(500))).toHaveLength(1);
  });

  it('packs whole paragraphs under the cap with an overlap tail', () => {
    const chunks = chunkStudyText(LONG_TEXT, 1200, 200);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(1400);
    // Overlap: the second chunk starts with the tail of the first.
    expect(chunks[1].startsWith(chunks[0].slice(-200).trim().slice(0, 40))).toBe(true);
  });
});

describe('StudyDocsService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects unreadable and oversized documents before touching the database', async () => {
    const fake = createFakeSupabase();
    const extractTextOnly = jest.fn().mockResolvedValue('too short');
    const { service } = buildService(fake, { extractTextOnly });
    const file = { buffer: Buffer.from('x'), originalname: 'scan.pdf', mimetype: 'application/pdf' };

    await expect(service.ingest('u1', file)).rejects.toThrow(BadRequestException);
    expect(fake.docs.size).toBe(0);

    extractTextOnly.mockResolvedValue('y'.repeat(STUDY_DOC_MAX_CHARS + 1));
    await expect(service.ingest('u1', file)).rejects.toThrow(/too large/i);
    expect(fake.docs.size).toBe(0);
    expect(STUDY_DOC_MIN_CHARS).toBe(200);
  });

  it('ingests in background: returns processing, then stores chunks and flips to ready', async () => {
    const fake = createFakeSupabase();
    const extractTextOnly = jest.fn().mockResolvedValue(LONG_TEXT);
    const complete = jest.fn();
    const { service, embeddings } = buildService(fake, { extractTextOnly, complete });

    const res = await service.ingest('u1', {
      buffer: Buffer.from('pdf'),
      originalname: 'biology.pdf',
      mimetype: 'application/pdf',
    });
    expect(res.status).toBe('processing');
    expect(res.title).toBe('biology');
    expect(res.chunk_count).toBeGreaterThan(0);

    const row = await waitForReady(fake, res.id);
    expect(row.status).toBe('ready');
    expect(row.processed_chunks).toBe(res.chunk_count);
    expect(fake.chunks).toHaveLength(res.chunk_count);
    expect(fake.chunks[0]).toMatchObject({ document_id: res.id, user_id: 'u1', chunk_index: 0 });
    expect(Array.isArray(fake.chunks[0].embedding)).toBe(true);
    expect(embeddings.generateBatchEmbeddings).toHaveBeenCalled();
    expect(complete).not.toHaveBeenCalled();
  });

  it('marks the document failed when embedding throws', async () => {
    const fake = createFakeSupabase();
    const extractTextOnly = jest.fn().mockResolvedValue(LONG_TEXT);
    const generateBatchEmbeddings = jest.fn().mockRejectedValue(new Error('azure down'));
    const { service } = buildService(fake, { extractTextOnly, generateBatchEmbeddings });

    const res = await service.ingest('u1', {
      buffer: Buffer.from('pdf'),
      originalname: 'bio.pdf',
      mimetype: 'application/pdf',
    });
    const row = await waitForReady(fake, res.id);
    expect(row.status).toBe('failed');
  });

  it('ask refuses unknown, foreign, and still-processing documents', async () => {
    const fake = createFakeSupabase();
    const { service } = buildService(fake);

    await expect(service.ask('u1', 'doc-zzz', 'what is this?')).rejects.toThrow(NotFoundException);

    fake.docs.set('doc-1', { id: 'doc-1', user_id: 'other', status: 'ready', title: 'x' });
    await expect(service.ask('u1', 'doc-1', 'what is this?')).rejects.toThrow(NotFoundException);

    fake.docs.set('doc-2', {
      id: 'doc-2', user_id: 'u1', status: 'processing',
      title: 'bio', chunk_count: 10, processed_chunks: 3,
    });
    await expect(service.ask('u1', 'doc-2', 'what is this?')).rejects.toThrow(/3\/10/);
  });

  it('ask guides the student when nothing in the document matches', async () => {
    const fake = createFakeSupabase();
    fake.docs.set('doc-1', { id: 'doc-1', user_id: 'u1', status: 'ready', title: 'Biology' });
    fake.rpcRows = [];
    const generateEmbedding = jest.fn(async () => VEC);
    const complete = jest.fn();
    const { service } = buildService(fake, { generateEmbedding, complete });

    const res = await service.ask('u1', 'doc-1', 'quantum chromodynamics?');
    expect(res.citations).toEqual([]);
    expect(res.answer).toContain('Biology');
    expect(complete).not.toHaveBeenCalled();
    expect(fake.rpc).toHaveBeenCalledWith(
      'match_study_chunks',
      expect.objectContaining({ p_user_id: 'u1', p_document_id: 'doc-1' }),
    );
  });

  it('ask returns a grounded answer with excerpt citations', async () => {
    const fake = createFakeSupabase();
    fake.docs.set('doc-1', { id: 'doc-1', user_id: 'u1', status: 'ready', title: 'Biology' });
    fake.rpcRows = [
      { chunk_index: 4, content: 'Chlorophyll absorbs red and blue light.', similarity: 0.9 },
      { chunk_index: 5, content: 'The Calvin cycle fixes carbon dioxide.', similarity: 0.8 },
    ];
    const complete = jest.fn(async () => ({
      choices: [{ message: { content: 'Plants absorb light [1] and fix CO2 [2].' } }],
    }));
    const { service } = buildService(fake, { complete });

    const res = await service.ask('u1', 'doc-1', 'how do plants eat light?');
    expect(res.answer).toContain('[1]');
    expect(res.citations).toEqual([
      { n: 1, chunk_index: 4, excerpt: 'Chlorophyll absorbs red and blue light.' },
      { n: 2, chunk_index: 5, excerpt: 'The Calvin cycle fixes carbon dioxide.' },
    ]);
    const call: any = (complete.mock.calls as any[])[0];
    expect(call[0].feature).toBe('study_doc_qa');
    expect(call[0].action).toBe('ai_chat');
    const userMsg = call[0].messages.find((m: any) => m.role === 'user').content as string;
    expect(userMsg).toContain('[1] Chlorophyll absorbs red and blue light.');
    const systemMsg = call[0].messages.find((m: any) => m.role === 'system').content as string;
    expect(systemMsg).toContain('ONLY the document excerpts');
  });

  it('deletes only the owner document', async () => {
    const fake = createFakeSupabase();
    fake.docs.set('doc-1', { id: 'doc-1', user_id: 'u1', status: 'ready', title: 'a' });
    fake.docs.set('doc-2', { id: 'doc-2', user_id: 'other', status: 'ready', title: 'b' });
    const { service } = buildService(fake);

    await service.deleteDocument('u1', 'doc-1');
    expect(fake.docs.has('doc-1')).toBe(false);
    expect(fake.docs.has('doc-2')).toBe(true);
  });
});
