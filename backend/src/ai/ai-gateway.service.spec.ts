import axios from 'axios';
import { EventEmitter } from 'events';
import { AiGatewayService } from './ai-gateway.service';
import { estimateCostKes } from './model-pricing';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

type MockConfig = Record<string, string | undefined>;

function configMock(values: MockConfig) {
  return { get: (key: string) => values[key] } as any;
}

function redisMock() {
  return {
    incrementRateLimit: jest.fn(() => Promise.resolve(1)),
    get: jest.fn(() => Promise.resolve(null)),
    set: jest.fn(() => Promise.resolve(undefined)),
  } as any;
}

/**
 * Supabase mock that captures ai_usage_logs inserts. logUsage reads
 * users.internet — single() resolves null and (importantly) any failure is
 * swallowed by logUsage itself, so a minimal chain suffices.
 */
function supabaseMock(loggedRows: any[]) {
  const chain = {
    select: () => chain,
    eq: () => chain,
    single: async () => ({ data: null }),
    insert: async (row: any) => {
      loggedRows.push(row);
      return { error: null };
    },
  };
  return { getClient: () => ({ from: () => chain }) } as any;
}

function buildService(values: MockConfig, loggedRows: any[] = []) {
  return new AiGatewayService(configMock(values), redisMock(), supabaseMock(loggedRows));
}

const AZURE_CHAT = {
  AZURE_API_KEY: 'k',
  AZURE_BASE_URL: 'https://sasapay-ai.openai.azure.com/openai/v1',
  AZURE_DEPLOYMENT_NAME: 'DeepSeek-V4-Flash',
  AZURE_VISION_DEPLOYMENT_NAME: 'gpt-5-nano',
};

function azureResponse(model: string) {
  return {
    data: {
      model,
      choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 100, completion_tokens: 50, total_tokens: 150 },
    },
  };
}

beforeEach(() => {
  mockedAxios.post.mockReset();
});

describe('AiGatewayService tutor routing (gpt-6-luna)', () => {
  it('sends tutor chat to AZURE_TUTOR_MODEL with max_completion_tokens and no temperature', async () => {
    const logged: any[] = [];
    const service = buildService({ ...AZURE_CHAT, AZURE_TUTOR_MODEL: 'gpt-6-luna' }, logged);
    mockedAxios.post.mockResolvedValue(azureResponse('gpt-6-luna-2026-09-22'));

    const result = await service.complete({
      userId: 'u1',
      messages: [{ role: 'user', content: 'Why is the sky blue?' }],
      action: 'ai_chat',
      feature: 'explain',
      options: { maxTokens: 5000 },
    });

    expect(axios.post).toHaveBeenCalledTimes(1);
    const [url, body] = mockedAxios.post.mock.calls[0];
    expect(String(url)).toContain('/chat/completions');
    expect((body as any).model).toBe('gpt-6-luna');
    expect((body as any).max_completion_tokens).toBe(5000);
    expect((body as any).max_tokens).toBeUndefined();
    expect((body as any).temperature).toBeUndefined();

    expect(result.model).toBe('gpt-6-luna-2026-09-22');
    // Usage logged on the model the provider actually served, cost ≠ 0.
    const row = logged.find((r) => r.feature === 'explain');
    expect(row.provider).toBe('azure');
    expect(row.model).toBe('gpt-6-luna-2026-09-22');
    expect(row.fallback_used).toBe(false);
    expect(row.output_tokens).toBe(50);
  });

  it('falls back to Groq when the tutor deployment fails, then falls back_used honestly', async () => {
    const logged: any[] = [];
    const service = buildService(
      { ...AZURE_CHAT, AZURE_TUTOR_MODEL: 'gpt-6-luna', GROQ_API_KEY: 'g', GROQ_MODEL: 'openai/gpt-oss-120b' },
      logged,
    );
    mockedAxios.post.mockImplementation(async (url: string) => {
      if (String(url).includes('groq.com')) {
        return {
          data: {
            model: 'openai/gpt-oss-120b',
            choices: [{ message: { content: 'ok' }, finish_reason: 'stop' }],
            usage: { prompt_tokens: 80, completion_tokens: 30, total_tokens: 110 },
          },
        };
      }
      throw { response: { status: 429 } };
    });

    const result = await service.complete({
      userId: 'u1',
      messages: [{ role: 'user', content: 'hello' }],
      action: 'ai_chat',
      feature: 'general',
    });

    expect(result.model).toBe('openai/gpt-oss-120b');
    const row = logged.find((r) => r.feature === 'general');
    expect(row.provider).toBe('groq');
    expect(row.fallback_used).toBe(true); // azure luna is the surface's primary
    expect(row.estimated_cost_kes).toBe(0); // groq is free
  });

  it('leaves quiz generation on the default deployment (Groq-first path)', async () => {
    const logged: any[] = [];
    const service = buildService({ ...AZURE_CHAT, AZURE_TUTOR_MODEL: 'gpt-6-luna' }, logged);
    mockedAxios.post.mockResolvedValue(azureResponse('DeepSeek-V4-Flash'));

    await service.complete({
      userId: 'u1',
      messages: [{ role: 'user', content: 'make a quiz' }],
      action: 'quiz_generator',
    });

    const [url, body] = mockedAxios.post.mock.calls[0];
    expect(String(url)).not.toContain('groq.com');
    expect((body as any).model).toBe('DeepSeek-V4-Flash');
    expect((body as any).max_tokens).toBeUndefined(); // uncapped unless caller budgets
    expect((body as any).temperature).toBe(0.6);
    const row = logged.find((r) => r.feature === 'quiz_generator');
    expect(row.fallback_used).toBe(true); // azure served (groq unconfigured) — historic semantics
  });

  it('behaves like before (DeepSeek fallback) when AZURE_TUTOR_MODEL is unset', async () => {
    const service = buildService({ ...AZURE_CHAT });
    mockedAxios.post.mockResolvedValue(azureResponse('DeepSeek-V4-Flash'));

    await service.complete({
      userId: 'u1',
      messages: [{ role: 'user', content: 'hi' }],
      action: 'ai_chat',
    });

    const [, body] = mockedAxios.post.mock.calls[0];
    expect((body as any).model).toBe('DeepSeek-V4-Flash');
    expect((body as any).max_completion_tokens).toBeUndefined();
  });
});

describe('estimateCostKes — cached input pricing', () => {
  it('bills cached input at $0.01 instead of $0.10', () => {
    const kes = estimateCostKes({
      provider: 'azure',
      model: 'gpt-6-luna-2026-09-22',
      inputTokens: 1_000_000,
      cachedTokens: 1_000_000,
      outputTokens: 0,
    });
    // 1M cached × 0.01 × 150 = 1.5 KES
    expect(kes).toBeCloseTo(1.5, 5);
  });

  it('splits cached and billable input', () => {
    const kes = estimateCostKes({
      provider: 'azure',
      model: 'gpt-6-luna-2026-09-22',
      inputTokens: 1_000_000,
      cachedTokens: 100_000,
      outputTokens: 0,
    });
    // 0.9M × 0.10 + 0.1M × 0.01 = 0.091 USD × 150
    expect(kes).toBeCloseTo(13.65, 5);
  });

  it('models without a cached rate bill cached at the full rate', () => {
    const kes = estimateCostKes({
      provider: 'azure',
      model: 'deepseek-v4-flash',
      inputTokens: 1_000_000,
      cachedTokens: 1_000_000,
      outputTokens: 0,
    });
    expect(kes).toBeCloseTo(0.19 * 150, 5);
  });
});

describe('AiGatewayService tutor streaming via the Responses API', () => {
  function fakeSseStream(lines: string[]) {
    const stream = new EventEmitter();
    queueMicrotask(() => {
      queueMicrotask(() => {
        for (const l of lines) stream.emit('data', Buffer.from(l + '\n'));
        stream.emit('end');
      });
    });
    return stream;
  }

  const RESPONSES_LINES = [
    'data: {"type":"response.reasoning_summary_text.delta","delta":"**Thinking** I"}',
    'data: {"type":"response.reasoning_summary_text.delta","delta":" must balance moments"}',
    'data: {"type":"response.output_text.delta","delta":"F = 20N"}',
    'data: {"type":"response.output_text.delta","delta":" opposite direction"}',
    'data: {"type":"response.completed","response":{"usage":{"input_tokens":2500,"output_tokens":900,"input_tokens_details":{"cached_tokens":200}}}}',
  ];

  it('streams reasoning + answer chunks and logs the REAL token usage', async () => {
    const logged: any[] = [];
    const service = buildService({ ...AZURE_CHAT, AZURE_TUTOR_MODEL: 'gpt-6-luna' }, logged);
    mockedAxios.post.mockImplementation(async (url: string) => {
      expect(String(url)).toContain('/responses');
      return { data: fakeSseStream(RESPONSES_LINES) };
    });

    const chunks: any[] = [];
    await new Promise<void>((resolve, reject) => {
      service
        .completeStream({
          userId: 'u1',
          messages: [
            { role: 'system', content: 'Be short.' },
            { role: 'user', content: 'lever problem' },
          ],
          feature: 'explain',
        })
        .subscribe({
          next: (c) => chunks.push(c),
          error: reject,
          complete: () => resolve(),
        });
    });

    const reasoning = chunks.filter((c) => c.reasoning);
    const answer = chunks.filter((c) => !c.reasoning && c.data);
    expect(reasoning.map((c) => c.data).join('')).toBe('**Thinking** I must balance moments');
    expect(answer.map((c) => c.data).join('')).toBe('F = 20N opposite direction');

    // Request shape: store disabled, system → instructions, summary on.
    const [, body] = mockedAxios.post.mock.calls[0];
    expect((body as any).store).toBe(false);
    expect((body as any).reasoning).toEqual({ summary: 'auto' });
    expect((body as any).instructions).toBe('Be short.');
    expect((body as any).input).toEqual([{ role: 'user', content: 'lever problem' }]);

    // Allow the async logUsage to land.
    await new Promise((r) => setTimeout(r, 50));
    const row = logged.find((r) => r.feature === 'explain');
    expect(row.provider).toBe('azure');
    expect(row.model).toBe('gpt-6-luna');
    expect(row.success).toBe(true);
    expect(row.fallback_used).toBe(false);
    // Real usage, not the chars/4 estimate.
    expect(row.input_tokens).toBe(2500);
    expect(row.output_tokens).toBe(900);
    // ((2500-200)*0.10 + 200*0.01 + 900*0.50) / 1M * 150 = 0.1023 KES
    expect(row.estimated_cost_kes).toBeCloseTo(0.1023, 5);
  });

  it('falls back to the chat-completions chain when the responses stream fails', async () => {
    const logged: any[] = [];
    const service = buildService(
      { ...AZURE_CHAT, AZURE_TUTOR_MODEL: 'gpt-6-luna', GROQ_API_KEY: 'g', GROQ_MODEL: 'openai/gpt-oss-120b' },
      logged,
    );
    mockedAxios.post.mockImplementation(async (url: string) => {
      if (String(url).includes('groq.com')) {
        return azureResponse('openai/gpt-oss-120b');
      }
      throw { response: { status: 404 } };
    });

    const result = await service.complete({
      userId: 'u1',
      messages: [{ role: 'user', content: 'hi' }],
      action: 'ai_chat',
      feature: 'general',
    });
    expect(result.model).toBe('openai/gpt-oss-120b');
    await new Promise((r) => setTimeout(r, 30));
    const row = logged.find((r) => r.feature === 'general');
    expect(row.fallback_used).toBe(true);
  });
});

describe('estimateCostKes — gpt-6-luna rates', () => {
  it('prices short-context luna at $0.10 in / $0.50 out (x USD_KES_RATE)', () => {
    const kes = estimateCostKes({
      provider: 'azure',
      model: 'gpt-6-luna-2026-09-22',
      inputTokens: 1_000_000,
      outputTokens: 1_000_000,
    });
    // (0.10 + 0.50) USD * 150 KES/USD
    expect(kes).toBeCloseTo(90, 5);
  });

  it('prices a real tutor-sized call realistically', () => {
    const kes = estimateCostKes({
      provider: 'azure',
      model: 'gpt-6-luna-2026-09-22',
      inputTokens: 2500,
      outputTokens: 900,
    });
    // (2500*0.10 + 900*0.50)/1M = 0.0007 USD * 150 = 0.105 KES/tutor msg
    expect(kes).toBeCloseTo(0.105, 4);
    expect(kes).toBeLessThan(0.5);
  });
});

describe('AiGatewayService stream truncation signalling', () => {
  function fakeStream(lines: string[]) {
    const stream = new EventEmitter();
    queueMicrotask(() => {
      queueMicrotask(() => {
        for (const l of lines) stream.emit('data', Buffer.from(l + '\n'));
        stream.emit('end');
      });
    });
    return stream;
  }

  async function collectChunks(service: AiGatewayService) {
    const chunks: any[] = [];
    await new Promise<void>((resolve, reject) => {
      service
        .completeStream({
          userId: 'u1',
          messages: [{ role: 'user', content: 'hi' }],
          feature: 'general',
        })
        .subscribe({ next: (c) => chunks.push(c), error: reject, complete: () => resolve() });
    });
    return chunks;
  }

  it('flags truncation when the Responses stream ends incomplete (max_output_tokens)', async () => {
    const service = buildService({ ...AZURE_CHAT, AZURE_TUTOR_MODEL: 'gpt-6-luna' });
    mockedAxios.post.mockImplementation(async () => ({
      data: fakeStream([
        'data: {"type":"response.output_text.delta","delta":"partial"}',
        'data: {"type":"response.completed","response":{"status":"incomplete","incomplete_details":{"reason":"max_output_tokens"},"usage":{"input_tokens":10,"output_tokens":5}}}',
      ]),
    }));
    const chunks = await collectChunks(service);
    const last = chunks[chunks.length - 1];
    expect(last.done).toBe(true);
    expect(last.truncated).toBe(true);
  });

  it('flags truncation when a chat-completions stream ends with finish_reason length', async () => {
    const service = buildService({ ...AZURE_CHAT });
    mockedAxios.post.mockImplementation(async () => ({
      data: fakeStream([
        'data: {"choices":[{"delta":{"content":"partial"},"finish_reason":null}]}',
        'data: {"choices":[{"delta":{},"finish_reason":"length"}]}',
        'data: [DONE]',
      ]),
    }));
    const chunks = await collectChunks(service);
    const last = chunks[chunks.length - 1];
    expect(last.done).toBe(true);
    expect(last.truncated).toBe(true);
  });

  it('leaves truncated unset on a normal stop', async () => {
    const service = buildService({ ...AZURE_CHAT });
    mockedAxios.post.mockImplementation(async () => ({
      data: fakeStream([
        'data: {"choices":[{"delta":{"content":"ok"},"finish_reason":null}]}',
        'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}',
        'data: [DONE]',
      ]),
    }));
    const chunks = await collectChunks(service);
    const last = chunks[chunks.length - 1];
    expect(last.done).toBe(true);
    expect(last.truncated).toBeUndefined();
  });
});