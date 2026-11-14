import { BadRequestException } from '@nestjs/common';
import {
  AudioService,
  countPodcastWords,
  estimatePodcastSeconds,
  assertPodcastWithinCap,
  PODCAST_MAX_WORDS,
  PODCAST_WORDS_PER_MINUTE,
  PODCAST_SUMMARY_TARGET_WORDS,
} from './audio.service';

const REAL_FETCH = global.fetch;

function configWith(values: Record<string, string | undefined>) {
  return { get: jest.fn((key: string) => values[key]) } as any;
}

function buildService(values: Record<string, string | undefined> = {}) {
  return new AudioService(
    configWith({
      GEMINI_API_KEY: 'gk',
      PODCAST_TTS_ENGINE: 'azure',
      AZURE_SPEECH_KEY: 'sk',
      AZURE_SPEECH_REGION: 'westeurope',
      AZURE_PODCAST_HOST_VOICE: 'en-US-JennyNeural',
      AZURE_PODCAST_TUTOR_VOICE: 'en-US-GuyNeural',
      ...values,
    }),
    { getClient: jest.fn() } as any,
    {} as any,
    {} as any,
  );
}

/** Minimal 44-byte-header RIFF WAV (what Azure riff-24khz-16bit returns). */
function makeRiffWav(pcmBytes: number): Buffer {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmBytes, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  return Buffer.concat([header, Buffer.alloc(pcmBytes)]);
}

function mockAzureWav(pcmBytes: number) {
  const wav = makeRiffWav(pcmBytes);
  (global.fetch as jest.Mock).mockResolvedValue({
    ok: true,
    status: 200,
    text: async () => '',
    arrayBuffer: async () => new Uint8Array(wav).buffer,
  });
}

describe('podcast word cap (160 wpm × 10 min)', () => {
  it('counts words with an empty-safe split', () => {
    expect(countPodcastWords('')).toBe(0);
    expect(countPodcastWords('  ')).toBe(0);
    expect(countPodcastWords('host  welcome\ntutor   hello')).toBe(4);
  });

  it('caps at ~1600 words for 10 minutes', () => {
    expect(PODCAST_MAX_WORDS).toBe(1600);
    expect(PODCAST_WORDS_PER_MINUTE).toBe(160);
  });

  it('allows 1600 words and rejects 1601 with the user message', () => {
    const atCap = Array(1600).fill('word').join(' ');
    expect(() => assertPodcastWithinCap(atCap)).not.toThrow();

    const over = Array(1601).fill('word').join(' ');
    expect(() => assertPodcastWithinCap(over)).toThrow(BadRequestException);
    expect(() => assertPodcastWithinCap(over)).toThrow(/Keep it under ~1600 words for 10 minutes/);
  });

  it('estimates 10 minutes at the cap and 5 at half', () => {
    expect(estimatePodcastSeconds(Array(1600).fill('word').join(' '))).toBe(600);
    expect(estimatePodcastSeconds(Array(800).fill('word').join(' '))).toBe(300);
  });
});

describe('AudioService.synthesizeDialogueAzure', () => {
  const ENV_KEYS = [
    'AZURE_SPEECH_KEY',
    'AZURE_SPEECH_REGION',
    'AZURE_SPEECH_ENDPOINT',
    'AZURE_SPEECH_VOICE',
    'AZURE_EMBEDDING_API_KEY',
    'AZURE_EMBEDDING_ENDPOINT',
    'AZURE_PODCAST_HOST_VOICE',
    'AZURE_PODCAST_TUTOR_VOICE',
    'PODCAST_TTS_ENGINE',
  ];
  let saved: Record<string, string | undefined>;

  beforeEach(() => {
    jest.clearAllMocks();
    saved = {};
    for (const k of ENV_KEYS) {
      saved[k] = process.env[k];
      delete process.env[k];
    }
    global.fetch = jest.fn() as any;
  });

  afterEach(() => {
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  afterAll(() => {
    global.fetch = REAL_FETCH;
  });

  it('synthesizes a two-speaker script via Azure SSML into one WAV', async () => {
    const service = buildService();
    mockAzureWav(200);

    const res = await service.synthesizeDialogueAzure('Host: Welcome to biology.\nTutor: Cells are <small>.');
    expect(res.mimeType).toBe('audio/wav');
    expect(res.buffer.slice(0, 4).toString('ascii')).toBe('RIFF');
    expect(res.buffer.slice(8, 12).toString('ascii')).toBe('WAVE');
    // One chunk → RIFF header + 200 PCM bytes, no inter-chunk gap.
    expect(res.buffer.length).toBe(44 + 200);

    expect((global.fetch as jest.Mock)).toHaveBeenCalledTimes(1);
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toContain('tts.speech.microsoft.com');
    expect(init.headers['Content-Type']).toBe('application/ssml+xml');
    expect(init.headers['X-Microsoft-OutputFormat']).toBe('riff-24khz-16bit-mono-pcm');
    // Lively delivery (was plain <voice>): host brighter/faster than tutor,
    // pitch varies per turn, breaks at sentence punctuation + between turns.
    // The 220ms inter-turn pause is INSIDE each <voice> — Azure rejects a
    // <break> between <voice> elements (direct child of <speak>) with 400.
    expect(init.body).toContain(`<voice name='en-US-JennyNeural'><prosody rate='108%' pitch='+5%'>Welcome to biology.</prosody><break time='220ms'/></voice>`);
    expect(init.body).toContain(`<voice name='en-US-GuyNeural'><prosody rate='102%' pitch='+3%'>Cells are &lt;small&gt;.</prosody><break time='220ms'/></voice>`);
    expect(init.body).toContain(`</prosody><break time='220ms'/></voice>`);
    expect(init.body).not.toContain('</voice><break');
  });

  it('stitches long scripts across chunks with a silence gap', async () => {
    const service = buildService();
    mockAzureWav(200);

    const longScript = `Host: ${'word '.repeat(800)}`;
    const res = await service.synthesizeDialogueAzure(longScript);
    expect((global.fetch as jest.Mock).mock.calls.length).toBeGreaterThan(1);
    // 24kHz × 2 bytes × 0.35s gap between chunks.
    const gap = 24000 * 2 * 0.35;
    const chunks = (global.fetch as jest.Mock).mock.calls.length;
    expect(res.buffer.length).toBe(44 + 200 * chunks + gap * (chunks - 1));
  });

  it('rejects empty scripts before any network', async () => {
    const service = buildService();
    await expect(service.synthesizeDialogueAzure('')).rejects.toThrow(BadRequestException);
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

/** Chain mock for the podcastBeta paths: quota check + library save + usage log. */
function mockSupabaseForPodcast() {
  return {
    getClient: jest.fn(() => ({
      from: jest.fn((table: string) => {
        if (table === 'ai_usage_logs') {
          return { insert: jest.fn().mockResolvedValue({ data: null }) };
        }
        if (table === 'podcasts') {
          return {
            select: jest.fn(() => ({
              eq: jest.fn(() => ({
                eq: jest.fn(() => ({
                  gte: jest.fn().mockResolvedValue({ count: 0, error: null }),
                })),
              })),
            })),
            insert: jest.fn(() => ({
              select: jest.fn(() => ({
                single: jest.fn().mockResolvedValue({ data: { id: 'ep-1' } }),
              })),
            })),
          };
        }
        return { insert: jest.fn().mockResolvedValue({ data: null }) };
      }),
    })),
    getFileById: jest.fn(),
  };
}

describe('AudioService podcast auto-summarize (NotebookLM-style)', () => {
  const ENV_KEYS = [
    'AZURE_SPEECH_KEY',
    'AZURE_SPEECH_REGION',
    'AZURE_SPEECH_ENDPOINT',
    'AZURE_SPEECH_VOICE',
    'AZURE_EMBEDDING_API_KEY',
    'AZURE_EMBEDDING_ENDPOINT',
    'AZURE_PODCAST_HOST_VOICE',
    'AZURE_PODCAST_TUTOR_VOICE',
    'PODCAST_TTS_ENGINE',
  ];
  let saved: Record<string, string | undefined>;

  beforeEach(() => {
    jest.clearAllMocks();
    saved = {};
    for (const k of ENV_KEYS) {
      saved[k] = process.env[k];
      delete process.env[k];
    }
    global.fetch = jest.fn() as any;
  });

  afterEach(() => {
    for (const k of ENV_KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  afterAll(() => {
    global.fetch = REAL_FETCH;
  });

  function buildHarness(overrides: { summary?: string; script?: string } = {}) {
    const summary = overrides.summary ?? Array(PODCAST_SUMMARY_TARGET_WORDS).fill('summaryword').join(' ');
    const script =
      overrides.script ??
      `Host: Welcome back to the show, today we cover the big lecture.\nTutor: Let us start with the definition of the core idea and one concrete example.\nHost: That clicks — let us tie it to the second part.\nTutor: Here is the second idea with another example and the recap.`;
    const gateway = {
      complete: jest.fn(async ({ action }: any) => {
        if (action === 'podcast_summarize') {
          return { choices: [{ message: { content: summary } }] };
        }
        if (action === 'podcast_script') {
          return { choices: [{ message: { content: script } }] };
        }
        throw new Error(`unexpected gateway action: ${action}`);
      }),
    };
    const r2 = {
      uploadFile: jest.fn().mockResolvedValue({
        publicUrl: 'https://r2.example.com/ep.wav',
        key: 'units/audio/ep.wav',
      }),
    };
    const service = new AudioService(
      configWith({
        GEMINI_API_KEY: 'gk',
        PODCAST_TTS_ENGINE: 'azure',
        AZURE_SPEECH_KEY: 'sk',
        AZURE_SPEECH_REGION: 'westeurope',
        AZURE_PODCAST_HOST_VOICE: 'en-US-JennyNeural',
        AZURE_PODCAST_TUTOR_VOICE: 'en-US-GuyNeural',
      }),
      mockSupabaseForPodcast() as any,
      r2 as any,
      gateway as any,
    );
    return { service, gateway, r2, summary, script };
  }

  it('summarizes an 10836-word source to the budget, then scripts + TTS (no rejection)', async () => {
    const { service, gateway, script } = buildHarness();
    mockAzureWav(200);

    const longSource = Array(10836).fill('lectureword').join(' ');
    expect(countPodcastWords(longSource)).toBe(10836);

    const result = await service.podcastBeta({ userId: 'user-1', text: longSource, title: 'Long lecture' });

    // Summarize happened (flag for the UI) and stayed under the hard cap.
    expect(result.sourceSummary).toBe(true);
    expect(result.audioUrl).toBe('https://r2.example.com/ep.wav');
    expect(result.id).toBe('ep-1');
    expect(result.seconds).toBeGreaterThan(0);

    // Gateway: one summarize call (NotebookLM prompt) + one script call from the summary.
    expect(gateway.complete).toHaveBeenCalledTimes(2);
    const summarizeCall = gateway.complete.mock.calls.find((c: any) => c[0]?.action === 'podcast_summarize');
    const scriptCall = gateway.complete.mock.calls.find((c: any) => c[0]?.action === 'podcast_script');
    expect(summarizeCall).toBeDefined();
    expect(scriptCall).toBeDefined();
    expect(summarizeCall[0].messages[0].content).toContain('NOTES:');
    expect(summarizeCall[0].messages[0].content).toContain('lectureword');
    // Script was built from the summary, not the raw 10836 words.
    expect(scriptCall[0].messages[0].content).toContain('summaryword');
    expect(scriptCall[0].messages[0].content).not.toContain(Array(100).fill('lectureword').join(' '));
    expect(countPodcastWords(script)).toBeLessThanOrEqual(PODCAST_MAX_WORDS);

    // Azure TTS ran for the dialogue script.
    expect(global.fetch).toHaveBeenCalled();
  });

  it('skips summarize for short sources (sourceSummary=false)', async () => {
    const { service, gateway } = buildHarness();
    mockAzureWav(200);

    const shortSource = Array(500).fill('shortword').join(' ');
    const result = await service.podcastBeta({ userId: 'user-1', text: shortSource });

    expect(result.sourceSummary).toBe(false);
    expect(gateway.complete).toHaveBeenCalledTimes(1);
    expect(gateway.complete.mock.calls[0][0].action).toBe('podcast_script');
  });

  it('summarizeSourceForPodcast trims a verbose summary back under the hard cap', async () => {
    const overSummary = Array(2500).fill('verbose').join(' ');
    const { service } = buildHarness({ summary: overSummary });

    const trimmed = await service.summarizeSourceForPodcast('user-1', Array(5000).fill('w').join(' '));
    expect(countPodcastWords(trimmed)).toBe(PODCAST_MAX_WORDS);
  });

  it('still 400s on empty input (no source to summarize)', async () => {
    const { service, gateway } = buildHarness();
    mockAzureWav(200);

    await expect(service.podcastBeta({ userId: 'user-1', text: '   ' })).rejects.toThrow(BadRequestException);
    expect(gateway.complete).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('script prompt asks for fun NotebookLM-style banter, not a dry summary', async () => {
    const { service, gateway } = buildHarness();
    mockAzureWav(200);

    await service.podcastBeta({ userId: 'user-1', text: Array(500).fill('shortword').join(' ') });

    const scriptCall = gateway.complete.mock.calls.find((c: any) => c[0]?.action === 'podcast_script');
    expect(scriptCall).toBeDefined();
    const prompt = scriptCall[0].messages[0].content as string;
    expect(prompt).toContain('FUN NotebookLM-style');
    expect(prompt).toContain('reacts out loud'); // Host reaction markers
    expect(prompt).toContain('follow-up');
    expect(prompt).toContain('analogy'); // concrete analogies per idea
    expect(prompt).toContain('dry humor');
    expect(prompt).toContain('Never read bullet points');
    expect(prompt).toContain('never at the listener'); // roast-safe
    expect(prompt).toContain('1600 words'); // 10-min cap wording intact
    expect(prompt).not.toContain('at most one short, clean, campus-flavored joke'); // old dry leash
  });

  it('fun banter script with reaction markers reaches TTS (not bullet markdown)', async () => {
    const funScript =
      `Host: Wait, so... that's actually the whole trick?\n` +
      `Tutor: Right? You know what I mean — think of a matatu leaving town early.\n` +
      `Host: Hold on, actually let me check I got that. So the driver is the mitochondria?\n` +
      `Tutor: Exactly — dry humor aside, that engine is where the energy really comes from.\n` +
      `Host: Okay, that's wild. So recap: one, two, three.`;
    const { service } = buildHarness({ script: funScript });
    mockAzureWav(200);

    const result = await service.podcastBeta({ userId: 'user-1', text: Array(500).fill('shortword').join(' ') });
    expect(result.audioUrl).toBe('https://r2.example.com/ep.wav');

    // Script characters carry Host reaction markers + dialectic back-and-forth.
    expect(funScript).toContain('Wait, so');
    expect(funScript).toContain('actually');
    expect(funScript).toContain('You know what I mean');
    expect(funScript).not.toMatch(/^\s*[-*]\s/m); // no bullet markdown

    // The spoken SSML carries the same words with lively delivery.
    expect(global.fetch).toHaveBeenCalled();
    const ssml = (global.fetch as jest.Mock).mock.calls[0][1].body as string;
    expect(ssml).toContain('Wait, so...');
    expect(ssml).toContain(`<prosody rate='108%'`); // host energy
    expect(ssml).toContain(`<prosody rate='102%'`); // tutor energy
    expect(ssml).toContain(`<break time='180ms'/>`); // pause at sentence punctuation
    expect(ssml).not.toMatch(/<voice[^>]*>-\s/);
  });
});
