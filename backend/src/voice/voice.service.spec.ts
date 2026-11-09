import { BadRequestException, HttpException } from '@nestjs/common';
import { VoiceService, resolveSpeechConfig } from './voice.service';

const REAL_FETCH = global.fetch;

function configWith(values: Record<string, string | undefined>) {
  return { get: jest.fn((key: string) => values[key]) } as any;
}

function buildService(values: Record<string, string | undefined> = {}) {
  const incrementRateLimit = jest.fn(async () => 1);
  const speak = jest.fn();
  const service = new VoiceService(
    configWith(values),
    { incrementRateLimit } as any,
    { speak } as any,
  );
  return { service, incrementRateLimit, speak };
}

function mockFetchOnce(status: number, body: any, binary = false) {
  (global.fetch as jest.Mock).mockResolvedValueOnce({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    arrayBuffer: async () => new Uint8Array(binary ? (body as Buffer) : Buffer.from('')).buffer,
  });
}

describe('resolveSpeechConfig', () => {
  const ENV_KEYS = ['AZURE_SPEECH_KEY', 'AZURE_SPEECH_REGION', 'AZURE_SPEECH_ENDPOINT', 'AZURE_EMBEDDING_API_KEY', 'AZURE_EMBEDDING_ENDPOINT'];
  let saved: Record<string, string | undefined>;

  beforeEach(() => {
    saved = {};
    for (const k of ENV_KEYS) {
      saved[k] = process.env[k];
      delete process.env[k];
    }
  });

  afterEach(() => {
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  it('prefers dedicated speech key + region with regional hosts', () => {
    const cfg = resolveSpeechConfig(configWith({ AZURE_SPEECH_KEY: 'sk', AZURE_SPEECH_REGION: 'westeurope' }));
    expect(cfg.key).toBe('sk');
    expect(cfg.sttUrl).toBe(
      'https://westeurope.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=en-US',
    );
    expect(cfg.ttsUrl).toBe('https://westeurope.tts.speech.microsoft.com/cognitiveservices/v1');
  });

  it('falls back to the embedding key and strips the OpenAI path', () => {
    const cfg = resolveSpeechConfig(
      configWith({
        AZURE_EMBEDDING_API_KEY: 'ek',
        AZURE_EMBEDDING_ENDPOINT: 'https://semestra.cognitiveservices.azure.com/openai/v1/',
      }),
    );
    expect(cfg.key).toBe('ek');
    expect(cfg.sttUrl).toBe(
      'https://semestra.cognitiveservices.azure.com/speech/recognition/conversation/cognitiveservices/v1?language=en-US',
    );
    expect(cfg.ttsUrl).toBe('https://semestra.cognitiveservices.azure.com/cognitiveservices/v1');
  });

  it('throws a setup error when key or endpoint is missing', () => {
    expect(() => resolveSpeechConfig(configWith({}))).toThrow(/not set up/);
    expect(() => resolveSpeechConfig(configWith({ AZURE_SPEECH_KEY: 'sk' }))).toThrow(/not set up/);
  });
});

describe('VoiceService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn() as any;
  });

  afterAll(() => {
    global.fetch = REAL_FETCH;
  });

  const SPEECH_ENV = {
    AZURE_SPEECH_KEY: 'sk',
    AZURE_SPEECH_REGION: 'westeurope',
  };

  it('rejects empty and oversized audio before any network', async () => {
    const { service } = buildService(SPEECH_ENV);
    await expect(service.transcribe('u1', Buffer.alloc(0), 'audio/wav')).rejects.toThrow(BadRequestException);
    await expect(
      service.transcribe('u1', Buffer.alloc(11 * 1024 * 1024), 'audio/wav'),
    ).rejects.toThrow(/too long/);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('rate-limits transcription bursts', async () => {
    const { service, incrementRateLimit } = buildService(SPEECH_ENV);
    incrementRateLimit.mockResolvedValueOnce(21);
    await expect(service.transcribe('u1', Buffer.from([1, 2]), 'audio/wav')).rejects.toThrow(HttpException);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('transcribes by forwarding bytes with the key header', async () => {
    const { service } = buildService(SPEECH_ENV);
    mockFetchOnce(200, { RecognitionStatus: 'Success', DisplayText: 'What is photosynthesis?' });

    const res = await service.transcribe('u1', Buffer.from([1, 2, 3]), 'audio/webm;codecs=opus');
    expect(res).toEqual({ text: 'What is photosynthesis?' });

    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toContain('stt.speech.microsoft.com');
    expect(init.method).toBe('POST');
    expect(init.headers['Ocp-Apim-Subscription-Key']).toBe('sk');
    expect(init.headers['Content-Type']).toBe('audio/webm');
  });

  it('transcribe failures always offer the typed fallback', async () => {
    const { service } = buildService(SPEECH_ENV);

    mockFetchOnce(401, {});
    await expect(service.transcribe('u1', Buffer.from([1]), 'audio/wav')).rejects.toThrow(/invalid/);

    mockFetchOnce(200, { RecognitionStatus: 'NoMatch' });
    await expect(service.transcribe('u1', Buffer.from([1]), 'audio/wav')).rejects.toThrow(/could not hear/i);

    (global.fetch as jest.Mock).mockRejectedValueOnce(new Error('socket hangup'));
    await expect(service.transcribe('u1', Buffer.from([1]), 'audio/wav')).rejects.toThrow(/type your question/);
  });

  it('speak uses the Gemini tutor voice first', async () => {
    const { service, speak } = buildService(SPEECH_ENV);
    speak.mockResolvedValue({ audioUrl: 'https://r2/x.wav', key: 'k', seconds: 5 });

    const res = await service.speak('u1', 'Hello **there**!');
    expect(res).toEqual({ engine: 'gemini', audioUrl: 'https://r2/x.wav', seconds: 5 });
    expect(speak).toHaveBeenCalledWith(expect.objectContaining({ text: 'Hello there!', userId: 'u1' }));
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('speak falls back to Azure TTS with inline base64 when Gemini is down', async () => {
    const { service, speak } = buildService(SPEECH_ENV);
    speak.mockRejectedValue(new Error('GEMINI_API_KEY is missing'));
    mockFetchOnce(200, Buffer.from([0x49, 0x44, 0x33]), true);

    const res = await service.speak('u1', 'Hi <there> & welcome');
    expect(res.engine).toBe('azure');
    expect(res.audioBase64).toBe(Buffer.from([0x49, 0x44, 0x33]).toString('base64'));
    expect(res.mimeType).toBe('audio/mpeg');

    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toContain('tts.speech.microsoft.com');
    expect(init.headers['Content-Type']).toBe('application/ssml+xml');
    expect(init.body).toContain('&lt;there&gt; &amp; welcome');
  });

  it('speak rejects empty and overlong text', async () => {
    const { service, speak } = buildService(SPEECH_ENV);
    await expect(service.speak('u1', '   ')).rejects.toThrow(BadRequestException);
    await expect(service.speak('u1', 'x'.repeat(2001))).rejects.toThrow(/too long/);
    expect(speak).not.toHaveBeenCalled();
  });
});
