import { HumanizeService } from './humanize.service';

const LONG_HUMAN = (
  'Fieldwork in the market started before dawn. Traders arrange tomatoes in small pyramids while the tea sellers shout over diesel generators, ' +
  'and by seven the whole street smells of charcoal and overripe mango. I\'d counted forty-three stalls before giving up. ' +
  'No. The chairman arrived late. He listened for ten minutes, promised a new drainage channel, and left before anyone could ask. He didn\'t like questions.'
).repeat(2);

const judgeJson = (score: number, tells: string[] = []) =>
  JSON.stringify({ score, confidence: 0.8, flags: [], tells });

function mockGateway(queue: Array<{ feature: string; content: string }>) {
  return jest.fn().mockImplementation((input: { feature?: string }) => {
    const next = queue.shift();
    if (!next) throw new Error(`Unexpected gateway call (feature=${input.feature})`);
    return Promise.resolve({ model: 'test-model', choices: [{ message: { content: next.content } }] });
  });
}

function makeService(complete: jest.Mock) {
  const redis = { get: jest.fn().mockResolvedValue(null), set: jest.fn().mockResolvedValue(undefined) };
  const service = new HumanizeService({ complete } as any, redis as any);
  return { service, redis };
}

describe('HumanizeService', () => {
  it('rejects too-short text without calling the model', async () => {
    const complete = jest.fn();
    const { service } = makeService(complete);
    await expect(service.detect('user-1', 'Too short.')).rejects.toThrow(/at least 200 characters/);
    expect(complete).not.toHaveBeenCalled();
  });

  it('rejects oversized text without calling the model', async () => {
    const complete = jest.fn();
    const { service } = makeService(complete);
    await expect(service.detect('user-1', 'x'.repeat(10001))).rejects.toThrow(/at most 10000/);
    expect(complete).not.toHaveBeenCalled();
  });

  it('returns cached verdicts without calling the model', async () => {
    const complete = jest.fn();
    const redis = { get: jest.fn().mockResolvedValue({ score: 12, band: 'likely_human' }), set: jest.fn() };
    const service = new HumanizeService({ complete } as any, redis as any);
    const result = await service.detect('user-1', LONG_HUMAN);
    expect(result.cached).toBe(true);
    expect(result.score).toBe(12);
    expect(complete).not.toHaveBeenCalled();
  });

  it('takes the median of 3 judge samples, not the average', async () => {
    const complete = mockGateway([
      { feature: 'humanize-detect', content: judgeJson(80) },
      { feature: 'humanize-detect', content: judgeJson(30) },
      { feature: 'humanize-detect', content: judgeJson(70) },
    ]);
    const { service } = makeService(complete);
    // Neutral linguistic/statistical contributions can't pull the median far off 70.
    const result = await service.detect('user-1', LONG_HUMAN);
    expect(result.contributions.find((c) => c.signal === 'llm_judge')!.score).toBe(70);
  });

  it('tolerates malformed judge JSON instead of crashing', async () => {
    const complete = mockGateway([
      { feature: 'humanize-detect', content: 'not json at all {{{' },
      { feature: 'humanize-detect', content: judgeJson(60) },
      { feature: 'humanize-detect', content: judgeJson(62) },
    ]);
    const { service } = makeService(complete);
    const result = await service.detect('user-1', LONG_HUMAN);
    expect(typeof result.score).toBe('number');
    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(100);
  });

  it('skips the statistical signal cleanly when no local model exists', async () => {
    const complete = mockGateway([
      { feature: 'humanize-detect', content: judgeJson(20) },
      { feature: 'humanize-detect', content: judgeJson(22) },
      { feature: 'humanize-detect', content: judgeJson(18) },
    ]);
    const { service } = makeService(complete);
    const result = await service.detect('user-1', LONG_HUMAN);
    expect(result.contributions.some((c) => c.signal === 'perplexity_model')).toBe(false);
    expect(typeof result.score).toBe('number');
  });

  it('humanize returns immediately when already under target', async () => {
    const complete = mockGateway([
      { feature: 'humanize-detect', content: judgeJson(3) },
      { feature: 'humanize-detect', content: judgeJson(4) },
      { feature: 'humanize-detect', content: judgeJson(2) },
    ]);
    const { service } = makeService(complete);
    const result = await service.humanize('user-1', LONG_HUMAN, 5, 3);
    expect(result.metTarget).toBe(true);
    expect(result.rounds).toHaveLength(1);
    expect(complete).toHaveBeenCalledTimes(3); // detect only, no rewrites
  });

  it('humanize loops rewrite→rescore until the target is met', async () => {
    // Fixture must read like a SUCCESSFUL humanization: contractions, varied
    // openers, mixed rhythm. The aggressive detector scores synthetic
    // padding-blocks as AI, which would (correctly) keep the loop going.
    const rewritten =
      'Rewritten draft. Short sentences. Then a much longer one that wanders through the afternoon market, past the tea sellers and the diesel generators, all the way to the chairman who arrived late. Done. ' +
      'It didn\'t matter that we\'d lost count by seven; the stalls blur together after forty anyway. I\'d have kept counting, but the tea seller waved me over and I couldn\'t say no. ' +
      'A little extra padding keeps this synthetic case above the service\'s minimum length. It\'s not poetry, but it\'ll do the job. ' +
      'Some sentences run long and others don\'t. That\'s the point.';
    const complete = mockGateway([
      { feature: 'humanize-detect', content: judgeJson(85, ['metronomic rhythm']) },
      { feature: 'humanize-detect', content: judgeJson(86, ['metronomic rhythm']) },
      { feature: 'humanize-detect', content: judgeJson(84, ['metronomic rhythm']) },
      { feature: 'humanize-rewrite', content: rewritten },
      { feature: 'humanize-detect', content: judgeJson(3) },
      { feature: 'humanize-detect', content: judgeJson(4) },
      { feature: 'humanize-detect', content: judgeJson(2) },
    ]);
    const { service } = makeService(complete);
    const result = await service.humanize('user-1', LONG_HUMAN, 5, 3);
    expect(result.metTarget).toBe(true);
    expect(result.rounds).toHaveLength(2);
    expect(result.finalText).toBe(rewritten.trim());
    expect(result.finalScore).toBeLessThanOrEqual(5);
  });

  it('keeps the original when rewrites degenerate twice', async () => {
    const complete = mockGateway([
      { feature: 'humanize-detect', content: judgeJson(85) },
      { feature: 'humanize-detect', content: judgeJson(85) },
      { feature: 'humanize-detect', content: judgeJson(85) },
      { feature: 'humanize-rewrite', content: 'Too short.' },
      { feature: 'humanize-rewrite', content: 'Still tiny.' },
    ]);
    const { service } = makeService(complete);
    const result = await service.humanize('user-1', LONG_HUMAN, 5, 3);
    expect(result.metTarget).toBe(false);
    expect(result.finalText).toBe(LONG_HUMAN.replace(/\s+/g, ' ').trim());
    expect(result.rounds).toHaveLength(1); // no successful rescore appended
  });
});
