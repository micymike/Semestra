import { BadRequestException, HttpException, NotFoundException } from '@nestjs/common';
import { DeepResearchService } from './deep-research.service';

function createFakeSupabase() {
  const reports: any[] = [];
  const fake: any = {
    reports,
    from: (table: string) => {
      if (table !== 'deep_research_reports') throw new Error(`unexpected table ${table}`);
      const st: any = { op: null, payload: null, filters: [] as Array<[string, any]> };
      const match = (r: any) => st.filters.every(([k, v]: any) => r[k] === v);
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
        eq: (k: string, v: any) => {
          st.filters.push([k, v]);
          return b;
        },
        order: () => b,
        limit: () => b,
        single: async () => {
          const row = {
            id: `rep-${reports.length + 1}`,
            created_at: new Date().toISOString(),
            ...st.payload,
          };
          reports.push(row);
          return { data: row, error: null };
        },
        maybeSingle: async () => {
          const first = reports.filter(match)[0] ?? null;
          return { data: first, error: null };
        },
        then: (res: any, rej: any) =>
          Promise.resolve({ data: reports.filter(match), error: null }).then(res, rej),
      };
      return b;
    },
  };
  return fake;
}

function src(url: string, title: string) {
  return {
    id: 'S1',
    title,
    url,
    domain: new URL(url).hostname,
    snippet: `Snippet about ${title}.`,
    quality: 'general' as const,
  };
}

function buildService(fake: any) {
  const complete = jest.fn();
  const findSources = jest.fn();
  const incrementRateLimit = jest.fn(async () => 1);
  const service = new DeepResearchService(
    { getClient: () => fake } as any,
    { complete } as any,
    { findSources } as any,
    { incrementRateLimit } as any,
  );
  return { service, complete, findSources, incrementRateLimit };
}

describe('DeepResearchService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects empty topics and rate-limited users before any work', async () => {
    const fake = createFakeSupabase();
    const { service, complete, findSources, incrementRateLimit } = buildService(fake);

    await expect(service.run('u1', '  ', 'quick')).rejects.toThrow(BadRequestException);
    expect(incrementRateLimit).not.toHaveBeenCalled();

    incrementRateLimit.mockResolvedValueOnce(6);
    await expect(service.run('u1', 'photosynthesis', 'quick')).rejects.toThrow(HttpException);
    expect(complete).not.toHaveBeenCalled();
    expect(findSources).not.toHaveBeenCalled();
  });

  it('plans, fans out searches, dedupes, synthesizes, and persists', async () => {
    const fake = createFakeSupabase();
    const { service, complete, findSources } = buildService(fake);

    complete
      .mockResolvedValueOnce({
        choices: [{ message: { content: '["light reactions", "calvin cycle"]' } }],
      })
      .mockResolvedValueOnce({
        choices: [{ message: { content: '## Report\nPlants do things [R1][R2].\n\n## Sources\n' } }],
      });
    findSources.mockImplementation(async (_user: string, q: string) => {
      if (q === 'photosynthesis') return [src('https://a.edu/1', 'Light'), src('https://b.org/2', 'Carbon')];
      if (q === 'light reactions') return [src('https://b.org/2', 'Carbon dup'), src('https://c.com/3', 'Chloro')];
      return [src('https://d.com/4', 'Stomata')];
    });

    const res = await service.run('u1', 'photosynthesis', 'standard');

    // Plan call asked for JSON sub-questions; 4 configured for standard.
    const [planCall, writeCall] = (complete.mock.calls as any[]).map((c) => c[0]);
    expect(planCall.action).toBe('deep_research_plan');
    expect(writeCall.action).toBe('deep_research_write');
    expect(writeCall.feature).toBe('deep_research');

    // Fan-out: topic + 2 parsed sub-questions.
    expect(findSources).toHaveBeenCalledTimes(3);
    expect(findSources.mock.calls.map((c: any[]) => c[1])).toEqual(
      expect.arrayContaining(['photosynthesis', 'light reactions', 'calvin cycle']),
    );

    // Deduped by URL (b.org seen twice) and re-id'd R1..R4.
    expect(res.sources.map((s) => s.id)).toEqual(['R1', 'R2', 'R3', 'R4']);
    expect(new Set(res.sources.map((s) => s.url)).size).toBe(4);
    expect(res.subQuestions).toEqual(['light reactions', 'calvin cycle']);

    // Synthesis prompt carried the numbered evidence.
    const userMsg = writeCall.messages.find((m: any) => m.role === 'user').content as string;
    expect(userMsg).toContain('[R1] Light');
    expect(userMsg).toContain('[R2] Carbon');

    // Persisted and returned with the stored id.
    expect(res.id).toBe('rep-1');
    expect(res.report).toContain('## Report');
    expect(fake.reports).toHaveLength(1);
    expect(fake.reports[0]).toMatchObject({ user_id: 'u1', topic: 'photosynthesis', depth: 'standard' });
    expect(fake.reports[0].sources).toHaveLength(4);
  });

  it('falls back to the topic alone when planning fails', async () => {
    const fake = createFakeSupabase();
    const { service, complete, findSources } = buildService(fake);

    complete
      .mockRejectedValueOnce(new Error('gateway down'))
      .mockResolvedValueOnce({ choices: [{ message: { content: 'Short report [R1].' } }] });
    findSources.mockResolvedValue([src('https://a.edu/1', 'Only')]);

    const res = await service.run('u1', 'mitochondria', 'quick');
    expect(findSources).toHaveBeenCalledTimes(2);
    expect(findSources.mock.calls[0][1]).toBe('mitochondria');
    expect(res.sources).toHaveLength(1);
    expect(res.report).toContain('Short report');
  });

  it('throws a helpful error when no sources exist anywhere', async () => {
    const fake = createFakeSupabase();
    const { service, complete, findSources } = buildService(fake);

    complete.mockResolvedValueOnce({ choices: [{ message: { content: '["q1 long enough here"]' } }] });
    findSources.mockResolvedValue([]);

    await expect(service.run('u1', 'xyzzq nonsense', 'quick')).rejects.toThrow(/different wording/);
    expect(complete).toHaveBeenCalledTimes(1);
    expect(fake.reports).toHaveLength(0);
  });

  it('lists and fetches only the owner reports', async () => {
    const fake = createFakeSupabase();
    fake.reports.push(
      { id: 'rep-1', user_id: 'u1', topic: 'a', depth: 'quick', report_md: 'R', sources: [], sub_questions: [] },
      { id: 'rep-2', user_id: 'other', topic: 'b', depth: 'deep', report_md: 'X', sources: [], sub_questions: [] },
    );
    const { service } = buildService(fake);

    const list = await service.listReports('u1');
    expect(list.map((r: any) => r.id)).toEqual(['rep-1']);

    const one = await service.getReport('u1', 'rep-1');
    expect(one.report).toBe('R');
    await expect(service.getReport('u1', 'rep-2')).rejects.toThrow(NotFoundException);
    await expect(service.getReport('u1', 'rep-zzz')).rejects.toThrow(NotFoundException);
  });
});
