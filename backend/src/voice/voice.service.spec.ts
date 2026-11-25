import { BadRequestException, HttpException } from '@nestjs/common';
import {
  VoiceService,
  buildAzureSpeakSsml,
  resolveRoastVoice,
  resolveRoastStyle,
  resolveSpeechConfig,
  resolveMaiConfig,
  parseDialogueTurns,
  buildAzureDialogueSsml,
  ROAST_VOICE_STYLE,
  DEFAULT_ROAST_VOICE,
} from './voice.service';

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
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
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
    expect(cfg.ttsUrl).toBe('https://semestra.cognitiveservices.azure.com/tts/cognitiveservices/v1');
  });

  it('throws a setup error when key or endpoint is missing', () => {
    expect(() => resolveSpeechConfig(configWith({}))).toThrow(/not set up/);
    expect(() => resolveSpeechConfig(configWith({ AZURE_SPEECH_KEY: 'sk' }))).toThrow(/not set up/);
  });
});

describe('resolveMaiConfig', () => {
  const MAI_ENV_KEYS = ['AZURE_MAI_KEY', 'AZURE_MAI_RESOURCE', 'AZURE_MAI_MODEL', 'AZURE_SPEECH_KEY', 'AZURE_SPEECH_RESOURCE', 'AZURE_SPEECH_ENDPOINT', 'AZURE_EMBEDDING_API_KEY', 'AZURE_EMBEDDING_ENDPOINT'];
  let saved: Record<string, string | undefined>;

  beforeEach(() => {
    saved = {};
    for (const k of MAI_ENV_KEYS) {
      saved[k] = process.env[k];
      delete process.env[k];
    }
  });

  afterEach(() => {
    for (const k of MAI_ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  it('prefers dedicated MAI key, resource and model', () => {
    const cfg = resolveMaiConfig(
      configWith({ AZURE_MAI_KEY: 'mk', AZURE_MAI_RESOURCE: 'myres', AZURE_MAI_MODEL: 'Custom-Model' }),
    );
    expect(cfg).toEqual({ key: 'mk', resource: 'myres', model: 'Custom-Model' });
  });

  it('derives the resource from the embedding endpoint and defaults the model', () => {
    const cfg = resolveMaiConfig(
      configWith({
        AZURE_EMBEDDING_API_KEY: 'ek',
        AZURE_EMBEDDING_ENDPOINT: 'https://semestra.cognitiveservices.azure.com/openai/v1/',
      }),
    );
    expect(cfg).toEqual({ key: 'ek', resource: 'semestra', model: 'MAI-Transcribe-2' });
  });

  it('throws a setup error when key or resource is missing', () => {
    expect(() => resolveMaiConfig(configWith({}))).toThrow(/not set up/);
    expect(() => resolveMaiConfig(configWith({ AZURE_EMBEDDING_API_KEY: 'ek' }))).toThrow(/not set up/);
  });
});

describe('buildAzureSpeakSsml', () => {
  it('keeps default prosody byte-identical with no style', () => {
    expect(buildAzureSpeakSsml('en-US-JennyNeural', 'Hi there', { pitch: 0, volume: 100 })).toBe(
      `<speak version='1.0' xml:lang='en-US'><voice name='en-US-JennyNeural'>Hi there</voice></speak>`,
    );
  });

  it('emits pitch and volume only — no speed control exists on this path', () => {
    const ssml = buildAzureSpeakSsml('en-US-JennyNeural', 'Hey', { pitch: -5, volume: 95 });
    expect(ssml).toContain(`<prosody pitch='-5%' volume='95%'><emphasis level='moderate'>Hey</emphasis></prosody>`);
    expect(ssml).not.toContain('mstts');
    expect(ssml).not.toContain('rate=');
  });

  it('wraps roast delivery in the expressive style with its namespace', () => {
    const ssml = buildAzureSpeakSsml('en-US-GuyNeural', 'You picked that', { pitch: -5, volume: 95 }, 'unfriendly', '1.5');
    expect(ssml).toContain(`xmlns:mstts='http://www.w3.org/2001/mstts'`);
    expect(ssml).toContain(
      `<prosody pitch='-5%' volume='95%'><mstts:express-as style='unfriendly' styledegree='1.5'><emphasis level='moderate'>You</emphasis> picked that</mstts:express-as></prosody>`,
    );
    expect(ssml).not.toContain('rate=');
  });

  it('ignores style values that are not lowercase tokens', () => {
    const ssml = buildAzureSpeakSsml('en-US-GuyNeural', 'Hey', { pitch: -5, volume: 95 }, `unfriendly'><!x`);
    expect(ssml).not.toContain('mstts');
    expect(ssml).toContain(`<prosody pitch='-5%' volume='95%'><emphasis level='moderate'>Hey</emphasis></prosody>`);
  });

  it('inserts a spoken beat between sentences so the roast breathes', () => {
    const ssml = buildAzureSpeakSsml('en-US-GuyNeural', 'You picked that? It is over here. Wow.', { pitch: -5, volume: 95 });
    expect(ssml).toContain(`<emphasis level='moderate'>You</emphasis> picked that?<break time='900ms'/> It is over here.<break time='450ms'/> Wow.`);
    // No break inside decimals or after the final sentence.
    const dec = buildAzureSpeakSsml('en-US-GuyNeural', 'Pi is 3.14 exactly.', { pitch: -5, volume: 95 });
    expect(dec).toContain('3.14 exactly.');
    expect(dec).not.toContain('3.<break');
    expect(dec.match(/<break/g)?.length ?? 0).toBe(0);
  });

  it('adds deadpan beats after em-dash pivots and setup colons', () => {
    const ssml = buildAzureSpeakSsml('en-US-GuyNeural', 'No way — listen up: this is it. Done.', { pitch: -5, volume: 95 });
    expect(ssml).toContain(`way —<break time='350ms'/> listen up:<break time='400ms'/> this is it.<break time='450ms'/> Done.`);
    // Colons without a following space (times, URLs) never break.
    const time = buildAzureSpeakSsml('en-US-GuyNeural', 'Meet at 12:30 sharp.', { pitch: -5, volume: 95 });
    expect(time).toContain('12:30 sharp.');
    expect(time.match(/<break/g)?.length ?? 0).toBe(0);
  });

  it('stresses shouted (ALL-CAPS) words strongly without touching single caps', () => {
    const ssml = buildAzureSpeakSsml('en-US-GuyNeural', 'I swear LIVER cooks everyday', { pitch: -5, volume: 95 });
    expect(ssml).toContain(`<emphasis level='moderate'>I</emphasis> swear <emphasis level='strong'>LIVER</emphasis> cooks everyday`);
  });

  it('never double-wraps a caps word that opens the line', () => {
    const ssml = buildAzureSpeakSsml('en-US-GuyNeural', 'LIVER cooks everyday', { pitch: -5, volume: 95 });
    expect(ssml).toContain(`<emphasis level='strong'>LIVER</emphasis> cooks everyday`);
    expect(ssml).not.toContain(`level='moderate'`);
  });

  it('validates the style degree into 0.01–2', () => {
    const p = { pitch: -5, volume: 95 };
    expect(buildAzureSpeakSsml('v', 'Hey there', p, 'unfriendly', 'bogus')).toContain(`styledegree='1'`);
    expect(buildAzureSpeakSsml('v', 'Hey there', p, 'unfriendly', '2.5')).toContain(`styledegree='2'`);
    expect(buildAzureSpeakSsml('v', 'Hey there', p, 'unfriendly')).toContain(`styledegree='1'`);
  });
});

describe('resolveRoastStyle', () => {
  it('serves unfriendly by default and angry for the savage tier', () => {
    expect(resolveRoastStyle(undefined)).toBe('unfriendly');
    expect(resolveRoastStyle({})).toBe('unfriendly');
    expect(resolveRoastStyle({ preset: 'roast' })).toBe('unfriendly');
    expect(resolveRoastStyle({ preset: 'roast', tier: 2 })).toBe('unfriendly');
    expect(resolveRoastStyle({ preset: 'roast', tier: 3 })).toBe('angry');
    expect(resolveRoastStyle({ preset: 'roast', tier: 99 })).toBe('angry');
  });
});

describe('resolveRoastVoice', () => {
  let saved: string | undefined;

  beforeEach(() => {
    saved = process.env.AZURE_ROAST_VOICE;
    delete process.env.AZURE_ROAST_VOICE;
  });

  afterEach(() => {
    if (saved === undefined) delete process.env.AZURE_ROAST_VOICE;
    else process.env.AZURE_ROAST_VOICE = saved;
  });

  it('defaults to the roast character voice and honors the override', () => {
    expect(DEFAULT_ROAST_VOICE).toBe('en-US-GuyNeural');
    expect(ROAST_VOICE_STYLE).toBe('unfriendly');
    expect(resolveRoastVoice(configWith({}))).toBe('en-US-GuyNeural');
    expect(resolveRoastVoice(configWith({ AZURE_ROAST_VOICE: 'en-US-DavisNeural' }))).toBe('en-US-DavisNeural');
  });
});

describe('parseDialogueTurns', () => {
  it('maps Host:/Tutor: lines to speakers', () => {
    expect(parseDialogueTurns('Host: Welcome!\nTutor: Cells are small.')).toEqual([
      { speaker: 'host', text: 'Welcome!' },
      { speaker: 'tutor', text: 'Cells are small.' },
    ]);
  });

  it('attributes unprefixed lines to the host', () => {
    expect(parseDialogueTurns('Welcome back, class.')).toEqual([
      { speaker: 'host', text: 'Welcome back, class.' },
    ]);
  });

  it('skips blank lines and empty turns', () => {
    expect(parseDialogueTurns('\nHost: \n\nTutor: Hello.\n')).toEqual([
      { speaker: 'tutor', text: 'Hello.' },
    ]);
  });
});

describe('buildAzureDialogueSsml', () => {
  it('embeds host and tutor voices in one document', () => {
    const ssml = buildAzureDialogueSsml('en-US-JennyNeural', 'en-US-GuyNeural', [
      { speaker: 'host', text: 'Welcome!' },
      { speaker: 'tutor', text: 'Cells are small.' },
    ]);
    expect(ssml).toContain(`<voice name='en-US-JennyNeural'><prosody rate='108%' pitch='+5%'>Welcome!</prosody><break time='220ms'/></voice>`);
    expect(ssml).toContain(`<voice name='en-US-GuyNeural'><prosody rate='102%' pitch='+3%'>Cells are small.</prosody><break time='220ms'/></voice>`);
    expect(ssml.startsWith(`<speak version='1.0' xml:lang='en-US'>`)).toBe(true);
    expect(ssml.endsWith('</speak>')).toBe(true);
  });

  it('gives the host more energy than the tutor and varies pitch per turn', () => {
    const ssml = buildAzureDialogueSsml('en-US-JennyNeural', 'en-US-GuyNeural', [
      { speaker: 'host', text: 'First point.' },
      { speaker: 'tutor', text: 'Second point.' },
      { speaker: 'host', text: 'Third point.' },
    ]);
    // Host rate 108% > tutor 102%; pitch cycles so consecutive turns differ.
    expect(ssml).toContain(`rate='108%'`);
    expect(ssml).toContain(`rate='102%'`);
    const pitches = [...ssml.matchAll(/pitch='([^']+)'/g)].map((m) => m[1]);
    expect(new Set(pitches).size).toBeGreaterThan(1);
  });

  it('inserts breaks at sentence punctuation and between turns', () => {
    const ssml = buildAzureDialogueSsml('en-US-JennyNeural', 'en-US-GuyNeural', [
      { speaker: 'host', text: 'Wait, really? That is wild. Explain please.' },
      { speaker: 'tutor', text: 'Gladly. Here is why.' },
    ]);
    expect(ssml).toContain(`<break time='180ms'/>`);
    // Inter-turn pause INSIDE each <voice>: Azure 400s (empty body) on a
    // <break> as a direct child of <speak>, so it must never sit between
    // two </voice>/<voice> elements.
    expect(ssml).toContain(`</prosody><break time='220ms'/></voice>`);
    expect(ssml).not.toContain('</voice><break');
    // One <voice> per turn.
    expect(ssml.match(/<voice name=/g)?.length).toBe(2);
    // Decimals survive (no fake break inside "3.14").
    const dec = buildAzureDialogueSsml('en-US-JennyNeural', 'en-US-GuyNeural', [
      { speaker: 'tutor', text: 'Pi is 3.14 exactly.' },
    ]);
    expect(dec).toContain('3.14 exactly');
    expect(dec).not.toContain('3.<break');
  });

  it('escapes markup in utterance text', () => {
    const ssml = buildAzureDialogueSsml('en-US-JennyNeural', 'en-US-GuyNeural', [
      { speaker: 'host', text: 'x > 5 & y < 10' },
    ]);
    expect(ssml).toContain('x &gt; 5 &amp; y &lt; 10');
    expect(ssml).not.toContain('x > 5');
  });

  it('returns an empty speak document for no turns', () => {
    const ssml = buildAzureDialogueSsml('en-US-JennyNeural', 'en-US-GuyNeural', []);
    expect(ssml).toContain(`<voice name='en-US-JennyNeural'></voice>`);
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

  const GEMINI_ENV = { GEMINI_API_KEY: 'gk' };
  const MAI_ENV = {
    AZURE_EMBEDDING_API_KEY: 'ek',
    AZURE_EMBEDDING_ENDPOINT: 'https://semestra.cognitiveservices.azure.com/openai/v1/',
  };

  it('rejects empty and oversized audio before any network', async () => {
    const { service } = buildService({ ...GEMINI_ENV, ...MAI_ENV });
    await expect(service.transcribe('u1', Buffer.alloc(0), 'audio/wav')).rejects.toThrow(BadRequestException);
    await expect(
      service.transcribe('u1', Buffer.alloc(11 * 1024 * 1024), 'audio/wav'),
    ).rejects.toThrow(/too long/);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('rate-limits transcription bursts', async () => {
    const { service, incrementRateLimit } = buildService({ ...GEMINI_ENV, ...MAI_ENV });
    incrementRateLimit.mockResolvedValueOnce(21);
    await expect(service.transcribe('u1', Buffer.from([1, 2]), 'audio/wav')).rejects.toThrow(HttpException);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('transcribes via the dedicated Gemini model by default', async () => {
    const { service } = buildService({ ...GEMINI_ENV, ...MAI_ENV });
    // Real gemini-3.5-transcribe shape: transcript lives under audioTranscription.
    mockFetchOnce(200, { candidates: [{ content: { parts: [{ audioTranscription: { text: 'What is photosynthesis?' } }] } }] });

    const res = await service.transcribe('u1', Buffer.from([1, 2, 3]), 'audio/webm;codecs=opus');
    expect(res).toEqual({ text: 'What is photosynthesis?' });

    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toContain('models/gemini-3.5-transcribe:generateContent');
    expect(init.method).toBe('POST');
    expect(init.headers['x-goog-api-key']).toBe('gk');
    const body = JSON.parse(init.body);
    expect(body.contents[0].parts[1].inlineData.mimeType).toBe('audio/webm');
  });

  it('still reads the classic parts[].text shape', async () => {
    const { service } = buildService({ ...GEMINI_ENV, ...MAI_ENV });
    mockFetchOnce(200, { candidates: [{ content: { parts: [{ text: 'Hello there.' }] } }] });

    const res = await service.transcribe('u1', Buffer.from([1, 2, 3]), 'audio/wav');
    expect(res).toEqual({ text: 'Hello there.' });
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('falls back to MAI fast-transcription when Gemini fails', async () => {
    const { service } = buildService({ ...GEMINI_ENV, ...MAI_ENV });
    // Gemini retired-model style 404, then MAI success with diarized phrases.
    mockFetchOnce(404, { error: { code: 404, message: 'model is no longer available' } });
    mockFetchOnce(200, { phrases: [{ text: 'Hello world', speaker: 0 }, { text: 'how are you?' }] });

    const res = await service.transcribe('u1', Buffer.from([1, 2, 3]), 'audio/mpeg');
    expect(res).toEqual({ text: 'Hello world how are you?' });

    const [url2, init2] = (global.fetch as jest.Mock).mock.calls[1];
    expect(url2).toContain('semestra.cognitiveservices.azure.com/speechtotext/transcriptions:transcribe');
    expect(init2.headers['Ocp-Apim-Subscription-Key']).toBe('ek');
    expect(init2.headers['Content-Type']).toMatch(/multipart\/form-data; boundary=/);
    expect(Buffer.from(init2.body).toString()).toContain('filename="audio.mp3"');
  });

  it('transcribe failures always offer the typed fallback', async () => {
    const { service } = buildService({ ...GEMINI_ENV, ...MAI_ENV });

    // Gemini down + MAI auth failure -> invalid-key message.
    mockFetchOnce(500, { error: 'boom' });
    mockFetchOnce(401, {});
    await expect(service.transcribe('u1', Buffer.from([1]), 'audio/wav')).rejects.toThrow(/invalid/);

    // Gemini down + MAI empty result -> could-not-hear message.
    mockFetchOnce(500, { error: 'boom' });
    mockFetchOnce(200, { phrases: [] });
    await expect(service.transcribe('u1', Buffer.from([1]), 'audio/wav')).rejects.toThrow(/could not hear/i);

    // Gemini down + MAI unreachable -> generic typed-fallback message.
    mockFetchOnce(500, { error: 'boom' });
    (global.fetch as jest.Mock).mockRejectedValueOnce(new Error('socket hangup'));
    await expect(service.transcribe('u1', Buffer.from([1]), 'audio/wav')).rejects.toThrow(/type your question/);
  });

  it('speak uses the Gemini tutor voice first', async () => {
    const { service, speak } = buildService({ AZURE_SPEECH_KEY: 'sk', AZURE_SPEECH_REGION: 'westeurope' });
    speak.mockResolvedValue({ audioUrl: 'https://r2/x.wav', key: 'k', seconds: 5 });

    const res = await service.speak('u1', 'Hello **there**!');
    expect(res).toEqual({ engine: 'gemini', audioUrl: 'https://r2/x.wav', seconds: 5 });
    expect(speak).toHaveBeenCalledWith(expect.objectContaining({ text: 'Hello there!', userId: 'u1' }));
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('speak falls back to Azure TTS with inline base64 when Gemini is down', async () => {
    const { service, speak } = buildService({ AZURE_SPEECH_KEY: 'sk', AZURE_SPEECH_REGION: 'westeurope' });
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
    const { service, speak } = buildService({ AZURE_SPEECH_KEY: 'sk', AZURE_SPEECH_REGION: 'westeurope' });
    await expect(service.speak('u1', '   ')).rejects.toThrow(BadRequestException);
    await expect(service.speak('u1', 'x'.repeat(2001))).rejects.toThrow(/too long/);
    expect(speak).not.toHaveBeenCalled();
  });

  it('roast speak uses the roast voice and expressive style, never Gemini', async () => {
    const saved = process.env.AZURE_ROAST_VOICE;
    delete process.env.AZURE_ROAST_VOICE;
    try {
      const { service, speak } = buildService({ AZURE_SPEECH_KEY: 'sk', AZURE_SPEECH_REGION: 'westeurope' });
      mockFetchOnce(200, Buffer.from([0x49, 0x44, 0x33]), true);

      const res = await service.speak('u1', 'You picked that one', { preset: 'roast' });
      expect(res.engine).toBe('azure');
      expect(speak).not.toHaveBeenCalled();

      const [, init] = (global.fetch as jest.Mock).mock.calls[0];
      expect(init.body).toContain(`<voice name='en-US-GuyNeural'>`);
      expect(init.body).toContain(`<mstts:express-as style='unfriendly'`);
      expect(init.body).toContain(`styledegree='1.5'`);
      expect(init.body).toContain(`pitch='-5%'`);
      expect(init.body).toContain(`volume='95%'`);
      expect(init.body).not.toContain('rate=');
      // Full-band MP3: the old 16kHz/32kbps tier sounded robotic/telephone-like.
      expect(init.headers['X-Microsoft-OutputFormat']).toBe('audio-24khz-96kbitrate-mono-mp3');
    } finally {
      if (saved === undefined) delete process.env.AZURE_ROAST_VOICE;
      else process.env.AZURE_ROAST_VOICE = saved;
    }
  });

  it('roast speak escalates to the angry style at savage tier', async () => {
    const { service, speak } = buildService({ AZURE_SPEECH_KEY: 'sk', AZURE_SPEECH_REGION: 'westeurope' });
    mockFetchOnce(200, Buffer.from([0x49, 0x44, 0x33]), true);

    const res = await service.speak('u1', 'You picked that one', { preset: 'roast', tier: 3 });
    expect(res.engine).toBe('azure');
    expect(speak).not.toHaveBeenCalled();

    const [, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(init.body).toContain(`<voice name='en-US-GuyNeural'>`);
    expect(init.body).toContain(`<mstts:express-as style='angry'`);
    expect(init.body).toContain(`styledegree='1.5'`);
  });

  it('roast speak retries without the style when Azure 400s (custom voice)', async () => {
    const { service } = buildService({
      AZURE_SPEECH_KEY: 'sk',
      AZURE_SPEECH_REGION: 'westeurope',
      AZURE_ROAST_VOICE: 'en-US-DavisNeural',
    });
    mockFetchOnce(400, {});
    mockFetchOnce(200, Buffer.from([0x49, 0x44, 0x33]), true);

    const res = await service.speak('u1', 'Try again', { preset: 'roast' });
    expect(res.engine).toBe('azure');
    expect(global.fetch).toHaveBeenCalledTimes(2);

    const firstBody = String((global.fetch as jest.Mock).mock.calls[0][1].body);
    const secondBody = String((global.fetch as jest.Mock).mock.calls[1][1].body);
    expect(firstBody).toContain(`<voice name='en-US-DavisNeural'>`);
    expect(firstBody).toContain('mstts:express-as');
    expect(secondBody).toContain(`<voice name='en-US-DavisNeural'>`);
    expect(secondBody).not.toContain('mstts');
  });

  it('retries once when the Azure request fails on transport, then succeeds', async () => {
    const { service } = buildService({ AZURE_SPEECH_KEY: 'sk', AZURE_SPEECH_REGION: 'westeurope' });
    (global.fetch as jest.Mock).mockRejectedValueOnce(new Error('fetch failed'));
    mockFetchOnce(200, Buffer.from([0x49, 0x44, 0x33]), true);

    const res = await service.speak('u1', 'Try again', { preset: 'roast' });
    expect(res.engine).toBe('azure');
    expect(res.audioBase64).toBe(Buffer.from([0x49, 0x44, 0x33]).toString('base64'));
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it('fails student-safe after the transport retry also fails', async () => {
    const { service } = buildService({ AZURE_SPEECH_KEY: 'sk', AZURE_SPEECH_REGION: 'westeurope' });
    (global.fetch as jest.Mock)
      .mockRejectedValueOnce(new Error('fetch failed'))
      .mockRejectedValueOnce(new Error('fetch failed'));

    await expect(service.speak('u1', 'Try again', { preset: 'roast' })).rejects.toThrow(
      /unavailable right now/,
    );
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

  it('tutor Azure fallback keeps the plain tutor voice without any style', async () => {
    const { service, speak } = buildService({ AZURE_SPEECH_KEY: 'sk', AZURE_SPEECH_REGION: 'westeurope' });
    speak.mockRejectedValue(new Error('down'));
    mockFetchOnce(200, Buffer.from([1]), true);

    await service.speak('u1', 'Hello there');
    const [, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(init.body).toContain(`<voice name='en-US-JennyNeural'>`);
    expect(init.body).not.toContain('mstts');
    expect(init.body).not.toContain('GuyNeural');
  });
});
