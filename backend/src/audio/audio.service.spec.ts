import { BadRequestException } from '@nestjs/common';
import {
  AudioService,
  countPodcastWords,
  estimatePodcastSeconds,
  assertPodcastWithinCap,
  PODCAST_MAX_WORDS,
  PODCAST_WORDS_PER_MINUTE,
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
    expect(init.body).toContain(`<voice name='en-US-JennyNeural'>Welcome to biology.</voice>`);
    expect(init.body).toContain(`<voice name='en-US-GuyNeural'>Cells are &lt;small&gt;.</voice>`);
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
