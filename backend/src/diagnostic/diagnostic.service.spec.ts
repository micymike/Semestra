import { BadRequestException, HttpException } from '@nestjs/common';
import { DiagnosticService } from './diagnostic.service';

function buildService() {
  const complete = jest.fn();
  const incrementRateLimit = jest.fn(async () => 1);
  const service = new DiagnosticService({ complete } as any, { incrementRateLimit } as any);
  return { service, complete, incrementRateLimit };
}

describe('DiagnosticService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('rejects empty units and rate-limited users before the gateway', async () => {
    const { service, complete, incrementRateLimit } = buildService();
    await expect(service.suggestTopics('u1', ' ')).rejects.toThrow(BadRequestException);
    expect(incrementRateLimit).not.toHaveBeenCalled();

    incrementRateLimit.mockResolvedValueOnce(11);
    await expect(service.suggestTopics('u1', 'Calculus')).rejects.toThrow(HttpException);
    expect(complete).not.toHaveBeenCalled();
  });

  it('parses a JSON topic array and caps the count', async () => {
    const { service, complete } = buildService();
    complete.mockResolvedValueOnce({
      choices: [{ message: { content: '["Limits", "Derivatives", "Integrals", "Series"]' } }],
    });
    const res = await service.suggestTopics('u1', 'Calculus', 3);
    expect(res).toEqual({ topics: ['Limits', 'Derivatives', 'Integrals'] });
    const [call] = (complete.mock.calls as any[]).map((c) => c[0]);
    expect(call.action).toBe('diagnostic_topics');
    expect(call.feature).toBe('diagnostic');
    expect(call.messages.find((m: any) => m.role === 'user').content).toContain('Calculus');
  });

  it('falls back to line-splitting and dedupes', async () => {
    const { service, complete } = buildService();
    complete.mockResolvedValueOnce({
      choices: [{ message: { content: '1. Limits\n2. Limits\n- Derivatives\n' } }],
    });
    const res = await service.suggestTopics('u1', 'Calculus');
    expect(res).toEqual({ topics: ['Limits', 'Derivatives'] });
  });

  it('throws a helpful error when nothing parses', async () => {
    const { service, complete } = buildService();
    complete.mockResolvedValueOnce({ choices: [{ message: { content: '...' } }] });
    await expect(service.suggestTopics('u1', 'Xenobiology')).rejects.toThrow(/full unit name/);
  });
});
