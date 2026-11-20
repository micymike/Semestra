import axios from 'axios';
import { EventEmitter } from 'events';
import { AiGatewayService } from './ai-gateway.service';
import { estimateCostKes, estimateTtsCostKes } from './model-pricing';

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

function buildService(values: MockConfig, loggedRows: any[] = [], helpSemestra?: any) {
  return new AiGatewayService(configMock(values), redisMock(), supabaseMock(loggedRows), undefined, helpSemestra);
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

describe('AiGatewayService tutor routing (explicit AZURE_TUTOR_MODEL)', () => {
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

  it('defaults to Claude Haiku via the Messages API when AZURE_TUTOR_MODEL is unset', async () => {
    const logged: any[] = [];
    const service = buildService({ ...AZURE_CHAT }, logged);
    mockedAxios.post.mockResolvedValue({
      data: {
        model: 'claude-haiku-5-5',
        content: [{ type: 'text', text: 'ok' }],
        stop_reason: 'end_turn',
        usage: { input_tokens: 100, output_tokens: 50 },
      },
    });

    const result = await service.complete({
      userId: 'u1',
      messages: [{ role: 'user', content: 'hi' }],
      action: 'ai_chat',
      feature: 'general',
    });

    const [url, body] = mockedAxios.post.mock.calls[0];
    expect(String(url)).toContain('/v1/messages');
    expect((body as any).model).toBe('claude-haiku-5-5');
    expect((body as any).temperature).toBeUndefined();
    expect(result.choices[0].message.content).toBe('ok');
    const row = logged.find((r) => r.feature === 'general');
    expect(row.provider).toBe('anthropic');
    expect(row.model).toBe('claude-haiku-5-5');
    expect(row.fallback_used).toBe(false);
    expect(row.output_tokens).toBe(50);
  });
});

describe('help_semestra LangChain tool', () => {
  it('retrieves official help and feeds it back to the model before answering', async () => {
    const helpSemestra = {
      search: jest.fn().mockResolvedValue(JSON.stringify({
        found: true,
        matches: [{ source: 'Getting started in Semestra', guidance: 'Start in the Study Hub.' }],
      })),
    };
    const service = buildService(AZURE_CHAT, [], helpSemestra);
    mockedAxios.post
      .mockResolvedValueOnce({
        data: {
          content: [{
            type: 'tool_use',
            id: 'help_1',
            name: 'help_semestra',
            input: { question: 'How do I use Semestra?' },
          }],
          usage: { input_tokens: 100, output_tokens: 20 },
          stop_reason: 'tool_use',
        },
      } as any)
      .mockResolvedValueOnce({
        data: {
          content: [{ type: 'text', text: 'Start in the Study Hub.' }],
          usage: { input_tokens: 150, output_tokens: 10 },
          stop_reason: 'end_turn',
        },
      } as any);

    const result = await service.complete({
      userId: 'student-1',
      action: 'ai_chat',
      messages: [
        { role: 'system', content: 'You are Semestra AI.' },
        { role: 'user', content: 'How do I use Semestra?' },
      ],
    });

    expect(helpSemestra.search).toHaveBeenCalledWith('How do I use Semestra?');
    expect(result.choices[0].message.content).toBe('Start in the Study Hub.');
    expect(mockedAxios.post).toHaveBeenCalledTimes(2);
    const firstBody = mockedAxios.post.mock.calls[0][1] as any;
    expect(firstBody.tools.some((tool: any) => tool.name === 'help_semestra')).toBe(true);
    const secondBody = mockedAxios.post.mock.calls[1][1] as any;
    expect(JSON.stringify(secondBody.messages)).toContain('Start in the Study Hub.');
  });

  it('routes product how-to turns from the streaming tutor through the tool loop', async () => {
    const helpSemestra = {
      search: jest.fn().mockResolvedValue(JSON.stringify({
        found: true,
        matches: [{ source: 'Getting started in Semestra', guidance: 'Start in the Study Hub.' }],
      })),
    };
    const service = buildService(AZURE_CHAT, [], helpSemestra);
    mockedAxios.post
      .mockResolvedValueOnce({
        data: {
          content: [{ type: 'tool_use', id: 'help_2', name: 'help_semestra', input: { question: 'How do I use Semestra?' } }],
          usage: { input_tokens: 100, output_tokens: 20 },
          stop_reason: 'tool_use',
        },
      } as any)
      .mockResolvedValueOnce({
        data: {
          content: [{ type: 'text', text: 'Start in the Study Hub.' }],
          usage: { input_tokens: 150, output_tokens: 10 },
          stop_reason: 'end_turn',
        },
      } as any);

    const chunks: any[] = [];
    await new Promise<void>((resolve, reject) => {
      service.completeStream({
        userId: 'student-1',
        feature: 'general',
        messages: [{ role: 'user', content: 'How do I use Semestra?' }],
      }).subscribe({
        next: (chunk) => chunks.push(chunk),
        error: reject,
        complete: resolve,
      });
    });

    expect(helpSemestra.search).toHaveBeenCalledWith('How do I use Semestra?');
    expect(chunks.map((chunk) => chunk.data).join('')).toBe('Start in the Study Hub.');
    expect(chunks[chunks.length - 1].done).toBe(true);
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
      model: 'deepseek-v3.2',
      inputTokens: 1_000_000,
      cachedTokens: 1_000_000,
      outputTokens: 0,
    });
    expect(kes).toBeCloseTo(0.58 * 150, 5);
  });

  it('deepseek-v4-flash bills cached input at its $0.028 Direct rate', () => {
    const kes = estimateCostKes({
      provider: 'azure',
      model: 'deepseek-v4-flash',
      inputTokens: 1_000_000,
      cachedTokens: 1_000_000,
      outputTokens: 0,
    });
    expect(kes).toBeCloseTo(0.028 * 150, 5);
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

  it('prices the -2 deployment label identically (quota/failover pair)', () => {
    const kes = estimateCostKes({
      provider: 'azure',
      model: 'gpt-4.1-mini-2',
      inputTokens: 1_000_000,
      outputTokens: 0,
    });
    expect(kes).toBeCloseTo(0.40 * 150, 5);
  });

  it('applies the long-context tier past the thresholds', () => {
    const lunaLong = estimateCostKes({
      provider: 'azure',
      model: 'gpt-6-luna',
      inputTokens: 300_000,
      outputTokens: 0,
    });
    expect(lunaLong).toBeCloseTo(300_000 * 0.20 / 1_000_000 * 150, 5);
    const haikuLong = estimateCostKes({
      provider: 'anthropic',
      model: 'claude-haiku-5-5',
      inputTokens: 120_000,
      outputTokens: 0,
    });
    expect(haikuLong).toBeCloseTo(120_000 * 0.50 / 1_000_000 * 150, 5);
    const haikuShort = estimateCostKes({
      provider: 'anthropic',
      model: 'claude-haiku-5-5',
      inputTokens: 50_000,
      outputTokens: 0,
    });
    expect(haikuShort).toBeCloseTo(50_000 * 0.10 / 1_000_000 * 150, 5);
  });

  it('prices Azure neural TTS per character, not per token', () => {
    const kes = estimateTtsCostKes({ chars: 13_511 });
    // 13511/1M * $15 * 150 = ~30.4 KES — the old token math logged ~0.28
    expect(kes).toBeCloseTo(30.4, 1);
    expect(estimateTtsCostKes({ chars: 0 })).toBe(0);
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
    const service = buildService({ ...AZURE_CHAT, AZURE_TUTOR_MODEL: 'DeepSeek-V4-Flash' });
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
    const service = buildService({ ...AZURE_CHAT, AZURE_TUTOR_MODEL: 'DeepSeek-V4-Flash' });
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
describe('AiGatewayService model selection (tutor picker)', () => {
  function fakeLines(lines: string[]) {
    const stream = new EventEmitter();
    queueMicrotask(() => {
      queueMicrotask(() => {
        for (const l of lines) stream.emit('data', Buffer.from(l + '\n'));
        stream.emit('end');
      });
    });
    return stream;
  }

  async function collect(service: AiGatewayService, input: any) {
    const chunks: any[] = [];
    await new Promise<void>((resolve, reject) => {
      service.completeStream(input).subscribe({ next: (c) => chunks.push(c), error: reject, complete: () => resolve() });
    });
    return chunks;
  }

  const chatOk = [
    'data: {"choices":[{"delta":{"content":"Hi"},"finish_reason":null}]}',
    'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}',
    'data: [DONE]',
  ];

  const anthropicOk = [
    'event: message_start',
    'data: {"type":"message_start","message":{"id":"m","usage":{"input_tokens":12}}}',
    '',
    'event: content_block_delta',
    'data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Hi"}}',
    '',
    'event: message_delta',
    'data: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":3}}',
    '',
    'event: message_stop',
    'data: {"type":"message_stop"}',
    '',
  ];

  it('ignores unknown model ids and keeps default routing', async () => {
    const service = buildService({ ...AZURE_CHAT, AZURE_TUTOR_MODEL: 'gpt-6-luna' });
    let gotUrl = '';
    mockedAxios.post.mockImplementation(async (url: string) => {
      gotUrl = url;
      return { status: 200, data: fakeLines([
        'data: {"type":"response.output_text.delta","delta":"Hi"}',
        'data: {"type":"response.completed","response":{"status":"completed","usage":{"input_tokens":10,"output_tokens":3}}}',
      ]) };
    });
    const chunks = await collect(service, { userId: 'u1', messages: [{ role: 'user', content: 'hi' }], feature: 'general', model: 'not-a-model' });
    expect(gotUrl).toContain('/responses');
    expect(chunks[chunks.length - 1].done).toBe(true);
  });

  it('streams text through the selected Azure deployment', async () => {
    const service = buildService({ ...AZURE_CHAT });
    let gotBody: any = null;
    mockedAxios.post.mockImplementation(async (url: string, body: any) => {
      gotBody = body;
      return { status: 200, data: fakeLines(chatOk) };
    });
    const chunks = await collect(service, { userId: 'u1', messages: [{ role: 'user', content: 'hi' }], feature: 'general', model: 'gpt-5-mini' });
    expect(gotBody.model).toBe('gpt-5-mini');
    expect(chunks[chunks.length - 1].done).toBe(true);
  });

  it('honours a multimodal pick for image traffic', async () => {
    const service = buildService({ ...AZURE_CHAT });
    let gotBody: any = null;
    mockedAxios.post.mockImplementation(async (url: string, body: any) => {
      gotBody = body;
      return { status: 200, data: fakeLines(chatOk) };
    });
    const chunks = await collect(service, {
      userId: 'u1',
      messages: [{ role: 'user', content: [
        { type: 'text', text: 'what is this' },
        { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAABBBB' } },
      ] }],
      feature: 'general',
      model: 'gpt-5-mini',
    });
    expect(gotBody.model).toBe('gpt-5-mini');
    expect(chunks[chunks.length - 1].done).toBe(true);
  });

  it('reroutes text-only picks with images to the vision deployment', async () => {
    const loggedRows: any[] = [];
    const service = buildService({ ...AZURE_CHAT }, loggedRows);
    let gotBody: any = null;
    mockedAxios.post.mockImplementation(async (url: string, body: any) => {
      gotBody = body;
      return { status: 200, data: fakeLines(chatOk) };
    });
    const chunks = await collect(service, {
      userId: 'u1',
      messages: [{ role: 'user', content: [
        { type: 'text', text: 'what is this' },
        { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAABBBB' } },
      ] }],
      feature: 'general',
      model: 'DeepSeek-V3.2',
    });
    expect(gotBody.model).toBe('gpt-5-nano');
    expect(chunks[chunks.length - 1].done).toBe(true);
    expect(loggedRows.length).toBeGreaterThan(0);
    expect(loggedRows[loggedRows.length - 1].fallback_used).toBe(true);
  });

  it('streams Anthropic picks via the Messages API with converted parts', async () => {
    const service = buildService({ ...AZURE_CHAT, ANTHROPIC_BASE_URL: 'https://anthropic.test/anthropic', ANTHROPIC_API_KEY: 'ak' });
    let gotUrl = '';
    let gotBody: any = null;
    mockedAxios.post.mockImplementation(async (url: string, body: any) => {
      gotUrl = url;
      gotBody = body;
      return { status: 200, data: fakeLines(anthropicOk) };
    });
    const chunks = await collect(service, {
      userId: 'u1',
      messages: [
        { role: 'system', content: 'Be brief.' },
        { role: 'user', content: [
          { type: 'text', text: 'describe this' },
          { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAABBBB' } },
        ] },
      ],
      feature: 'general',
      model: 'claude-haiku-5-5',
      options: { temperature: 0.6 },
    });
    expect(gotUrl).toBe('https://anthropic.test/anthropic/v1/messages');
    expect(gotBody.model).toBe('claude-haiku-5-5');
    expect(gotBody.temperature).toBeUndefined(); // Foundry rejects temperature
    expect(gotBody.system).toBe('Be brief.');
    expect(gotBody.messages).toHaveLength(1);
    expect(gotBody.messages[0].content).toContainEqual({ type: 'text', text: 'describe this' });
    expect(gotBody.messages[0].content).toContainEqual({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAABBBB' } });
    expect(gotBody.max_tokens).toBe(8000);
    expect(chunks.map((c) => c.data).join('')).toContain('Hi');
    expect(chunks[chunks.length - 1].done).toBe(true);
    expect(chunks[chunks.length - 1].truncated).toBeFalsy();
  });

  it('routes default image traffic to Luna now that it is multimodal', async () => {
    const service = buildService({ ...AZURE_CHAT, AZURE_TUTOR_MODEL: 'gpt-6-luna' });
    let gotBody: any = null;
    mockedAxios.post.mockImplementation(async (url: string, body: any) => {
      gotBody = body;
      return { status: 200, data: fakeLines(chatOk) };
    });
    const chunks = await collect(service, {
      userId: 'u1',
      messages: [{ role: 'user', content: [
        { type: 'text', text: 'what is this' },
        { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAABBBB' } },
      ] }],
      feature: 'general',
    });
    expect(gotBody.model).toBe('gpt-6-luna');
    expect(chunks[chunks.length - 1].done).toBe(true);
  });

  it('flags truncation on Anthropic max_tokens stop', async () => {
    const service = buildService({ ...AZURE_CHAT, ANTHROPIC_BASE_URL: 'https://anthropic.test/anthropic', ANTHROPIC_API_KEY: 'ak' });
    mockedAxios.post.mockImplementation(async () => ({
      status: 200,
      data: fakeLines([
        'event: message_start',
        'data: {"type":"message_start","message":{"id":"m"}}',
        '',
        'event: message_delta',
        'data: {"type":"message_delta","delta":{"stop_reason":"max_tokens"}}',
        '',
        'event: message_stop',
        'data: {"type":"message_stop"}',
        '',
      ]),
    }));
    const chunks = await collect(service, { userId: 'u1', messages: [{ role: 'user', content: 'hi' }], feature: 'general', model: 'claude-haiku-5-5' });
    expect(chunks[chunks.length - 1].done).toBe(true);
    expect(chunks[chunks.length - 1].truncated).toBe(true);
  });

  it('streams the default (unset tutor) through Claude Haiku, not as a fallback', async () => {
    const loggedRows: any[] = [];
    const service = buildService({ ...AZURE_CHAT }, loggedRows);
    let gotUrl = '';
    let gotBody: any = null;
    mockedAxios.post.mockImplementation(async (url: string, body: any) => {
      gotUrl = url;
      gotBody = body;
      return { status: 200, data: fakeLines(anthropicOk) };
    });
    const chunks = await collect(service, { userId: 'u1', messages: [{ role: 'user', content: 'hi' }], feature: 'general' });
    expect(gotUrl).toContain('/v1/messages');
    expect(gotBody.model).toBe('claude-haiku-5-5');
    expect(chunks.map((c) => c.data).join('')).toContain('Hi');
    expect(chunks[chunks.length - 1].done).toBe(true);
    await new Promise((r) => setTimeout(r, 30));
    const row = loggedRows[loggedRows.length - 1];
    expect(row.provider).toBe('anthropic');
    expect(row.model).toBe('claude-haiku-5-5');
    expect(row.fallback_used).toBe(false);
  });

  it('serves default image traffic on Claude without a vision reroute', async () => {
    const loggedRows: any[] = [];
    const service = buildService({ ...AZURE_CHAT }, loggedRows);
    let gotUrl = '';
    mockedAxios.post.mockImplementation(async (url: string) => {
      gotUrl = url;
      return { status: 200, data: fakeLines(anthropicOk) };
    });
    const chunks = await collect(service, {
      userId: 'u1',
      messages: [{ role: 'user', content: [
        { type: 'text', text: 'what is this' },
        { type: 'image_url', image_url: { url: 'data:image/png;base64,AAAABBBB' } },
      ] }],
      feature: 'general',
    });
    expect(gotUrl).toContain('/v1/messages');
    expect(chunks[chunks.length - 1].done).toBe(true);
    await new Promise((r) => setTimeout(r, 30));
    const row = loggedRows[loggedRows.length - 1];
    expect(row.provider).toBe('anthropic');
    expect(row.fallback_used).toBe(false);
  });
});
