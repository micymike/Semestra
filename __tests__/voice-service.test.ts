jest.mock('@/lib/supabase-client', () => ({
  supabase: { auth: { getSession: jest.fn() } },
}));



jest.mock('expo-file-system/legacy', () => ({
  writeAsStringAsync: jest.fn(),
  uploadAsync: jest.fn(),
  deleteAsync: jest.fn().mockResolvedValue(undefined),
  readDirectoryAsync: jest.fn().mockResolvedValue([]),
  cacheDirectory: 'file:///cache/',
  EncodingType: { Base64: 'base64' },
}));

jest.mock('expo-av', () => ({
  Audio: {
    Sound: { createAsync: jest.fn() },
    Recording: { createAsync: jest.fn() },
    RecordingOptionsPresets: { HIGH_QUALITY: { preset: true } },
    requestPermissionsAsync: jest.fn(),
    setAudioModeAsync: jest.fn(),
  },
}));

import { Platform } from 'react-native';
import * as FileSystemLegacy from 'expo-file-system/legacy';
import { Audio } from 'expo-av';
import { supabase } from '@/lib/supabase-client';
import {
  VoiceService,
  playVoiceUri,
  prefetchRoastAudio,
  takeRoastAudioUri,
  roastAudioKey,
  _clearRoastAudioForTest,
  stopVoicePlayback,
  startNativeRecording,
  startWebRecording,
  webmToWav16k,
} from '@/lib/voice-service';
import { BACKEND_URL } from '@/lib/api-config';

const mockedGetSession = supabase.auth.getSession as unknown as jest.Mock;
const mockedUploadAsync = FileSystemLegacy.uploadAsync as unknown as jest.Mock;
const mockedWrite = FileSystemLegacy.writeAsStringAsync as unknown as jest.Mock;
const mockedDeleteLegacy = FileSystemLegacy.deleteAsync as unknown as jest.Mock;
const mockedReadDir = FileSystemLegacy.readDirectoryAsync as unknown as jest.Mock;
const mockedCreateSound = Audio.Sound.createAsync as unknown as jest.Mock;
const mockedRequestPerms = Audio.requestPermissionsAsync as unknown as jest.Mock;
const mockFetch = jest.fn();
global.fetch = mockFetch as any;

function okJson(body: any, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
    json: async () => body,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockedGetSession.mockResolvedValue({ data: { session: { access_token: 'tok' } } });
});

describe('VoiceService.transcribe', () => {
  it('posts web audio as multipart and returns the text', async () => {
    (Platform as any).OS = 'web';
    const file = new File(['audio-bytes'], 'voice.webm', { type: 'audio/webm' });
    mockFetch.mockResolvedValueOnce(okJson({ text: 'What is photosynthesis?' }));

    const text = await VoiceService.transcribe({ uri: 'blob:x', name: 'voice.webm', mimeType: 'audio/webm', file });
    expect(text).toBe('What is photosynthesis?');
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe(`${BACKEND_URL}/voice/transcribe`);
    expect(init.body).toBeInstanceOf(FormData);
  });

  it('uploads native recordings on the native thread', async () => {
    (Platform as any).OS = 'ios';
    mockedUploadAsync.mockResolvedValueOnce({ status: 200, body: JSON.stringify({ text: 'Hi tutor' }) });

    const text = await VoiceService.transcribe({
      uri: 'file:///cache/voice.m4a', name: 'voice.m4a', mimeType: 'audio/mp4', file: null,
    });
    expect(text).toBe('Hi tutor');
    const [url, uri, opts] = mockedUploadAsync.mock.calls[0];
    expect(url).toBe(`${BACKEND_URL}/voice/transcribe`);
    expect(uri).toBe('file:///cache/voice.m4a');
    expect(opts.fieldName).toBe('audio');
  });

  it('surfaces backend failures and requires a session', async () => {
    (Platform as any).OS = 'web';
    mockFetch.mockResolvedValueOnce(okJson({ message: 'I could not hear anything.' }, 400));
    await expect(
      VoiceService.transcribe({ uri: 'blob:x', name: 'v.webm', mimeType: 'audio/webm', file: new File(['a'], 'v.webm') }),
    ).rejects.toThrow(/could not hear/i);

    mockedGetSession.mockResolvedValueOnce({ data: { session: null } });
    await expect(
      VoiceService.transcribe({ uri: 'blob:x', name: 'v.webm', mimeType: 'audio/webm', file: new File(['a'], 'v.webm') }),
    ).rejects.toThrow('Not authenticated');
  });
});

describe('VoiceService.speakToUri', () => {
  it('passes remote URLs straight through', async () => {
    mockFetch.mockResolvedValueOnce(okJson({ engine: 'gemini', audioUrl: 'https://r2/x.wav', seconds: 5 }));
    const uri = await VoiceService.speakToUri('Hello there');
    expect(uri).toBe('https://r2/x.wav');
    expect(mockedWrite).not.toHaveBeenCalled();
  });

  it('writes inline base64 to a cache file', async () => {
    mockFetch.mockResolvedValueOnce(
      okJson({ engine: 'azure', audioBase64: 'SUQz', mimeType: 'audio/mpeg', seconds: 2 }),
    );
    const uri = await VoiceService.speakToUri('Hi');
    expect(uri).toMatch(/^file:\/\/\/cache\/voice_\d+\.mp3$/);
    expect(mockedWrite).toHaveBeenCalledWith(uri, 'SUQz', { encoding: 'base64' });
  });

  it('deletes the previous reply before caching the next one', async () => {
    const now = jest.spyOn(Date, 'now').mockReturnValueOnce(1000).mockReturnValueOnce(2000);
    try {
      mockFetch
        .mockResolvedValueOnce(okJson({ engine: 'azure', audioBase64: 'AAA', seconds: 1 }))
        .mockResolvedValueOnce(okJson({ engine: 'azure', audioBase64: 'BBB', seconds: 1 }));
      const first = await VoiceService.speakToUri('one');
      const second = await VoiceService.speakToUri('two');
      expect(first).not.toBe(second);
      expect(mockedDeleteLegacy).toHaveBeenCalledWith(first, { idempotent: true });
    } finally {
      now.mockRestore();
    }
  });

  it('forwards the roast tier when provided, omits it otherwise', async () => {
    mockFetch.mockResolvedValueOnce(okJson({ engine: 'azure', audioBase64: 'AAA', seconds: 1 }));
    await VoiceService.speakToUri('x', { preset: 'roast', prosody: { pitch: -5, volume: 95 }, tier: 3 });
    expect(JSON.parse(mockFetch.mock.calls[0][1].body)).toMatchObject({ tier: 3 });
    mockFetch.mockResolvedValueOnce(okJson({ engine: 'azure', audioBase64: 'BBB', seconds: 1 }));
    await VoiceService.speakToUri('y', { preset: 'roast' });
    expect(JSON.parse(mockFetch.mock.calls[1][1].body)).not.toHaveProperty('tier');
  });
});

describe('roast audio prefetch cache', () => {
  beforeEach(async () => {
    await _clearRoastAudioForTest();
  });

  afterEach(() => {
    mockFetch.mockReset();
  });

  it('fetches each unique line once with the roast preset and serves it synchronously', async () => {
    (Platform as any).OS = 'ios';
    mockFetch.mockResolvedValueOnce(okJson({ engine: 'azure', audioBase64: 'SUQz', seconds: 1 }));

    await prefetchRoastAudio(['line one', 'line one', '  ']);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe(`${BACKEND_URL}/voice/speak`);
    expect(JSON.parse(init.body)).toMatchObject({ text: 'line one', preset: 'roast' });
    expect(takeRoastAudioUri('line one')).toBe(`file:///cache/roast_v7_${roastAudioKey('line one')}.mp3`);
    expect(takeRoastAudioUri('never fetched')).toBeNull();
  });

  it('forwards the served tier so the backend can escalate style', async () => {
    (Platform as any).OS = 'ios';
    mockFetch.mockResolvedValueOnce(okJson({ engine: 'azure', audioBase64: 'AAA', seconds: 1 }));
    await prefetchRoastAudio(['savage line'], 3);
    const [, init] = mockFetch.mock.calls[0];
    expect(JSON.parse(init.body)).toMatchObject({ text: 'savage line', preset: 'roast', tier: 3 });
  });

  it('sweeps roast files from older delivery versions once per session', async () => {
    (Platform as any).OS = 'ios';
    mockedReadDir.mockResolvedValueOnce(['roast_abc123.mp3', 'roast_v2_def456.mp3', 'roast_v3_aaa111.mp3', 'roast_v4_bbb222.mp3', 'roast_v5_ccc333.mp3', 'roast_v6_ddd444.mp3', 'roast_v7_eee555.mp3', 'voice_1.mp3']);
    mockFetch.mockResolvedValueOnce(okJson({ engine: 'azure', audioBase64: 'AAA', seconds: 1 }));

    await prefetchRoastAudio(['sweep me']);
    // Flush the fire-and-forget sweep.
    await new Promise((r) => setTimeout(r, 0));
    expect(mockedDeleteLegacy).toHaveBeenCalledWith('file:///cache/roast_abc123.mp3', { idempotent: true });
    expect(mockedDeleteLegacy).toHaveBeenCalledWith('file:///cache/roast_v2_def456.mp3', { idempotent: true });
    expect(mockedDeleteLegacy).toHaveBeenCalledWith('file:///cache/roast_v3_aaa111.mp3', { idempotent: true });
    expect(mockedDeleteLegacy).toHaveBeenCalledWith('file:///cache/roast_v4_bbb222.mp3', { idempotent: true });
    expect(mockedDeleteLegacy).toHaveBeenCalledWith('file:///cache/roast_v5_ccc333.mp3', { idempotent: true });
    expect(mockedDeleteLegacy).toHaveBeenCalledWith('file:///cache/roast_v6_ddd444.mp3', { idempotent: true });
    expect(mockedDeleteLegacy).not.toHaveBeenCalledWith(
      expect.stringContaining('roast_v7_eee555.mp3'),
      expect.anything(),
    );
    expect(mockedReadDir).toHaveBeenCalledTimes(1);

    // Second prefetch does not sweep again.
    mockFetch.mockResolvedValueOnce(okJson({ engine: 'azure', audioBase64: 'BBB', seconds: 1 }));
    await prefetchRoastAudio(['sweep me too']);
    expect(mockedReadDir).toHaveBeenCalledTimes(1);
  });

  it('dedupes concurrent prefetches and evicts the oldest file beyond capacity', async () => {
    (Platform as any).OS = 'ios';
    mockFetch.mockImplementation(() => Promise.resolve(okJson({ engine: 'azure', audioBase64: 'AAA', seconds: 1 })));

    const lines = Array.from({ length: 10 }, (_, i) => `roast ${i}`);
    await Promise.all([prefetchRoastAudio(lines), prefetchRoastAudio(lines)]);
    expect(mockFetch).toHaveBeenCalledTimes(10);
    expect(takeRoastAudioUri('roast 0')).toBeNull();
    expect(takeRoastAudioUri('roast 1')).toBeNull();
    expect(takeRoastAudioUri('roast 9')).toBe(`file:///cache/roast_v7_${roastAudioKey('roast 9')}.mp3`);
    expect(mockedDeleteLegacy).toHaveBeenCalledWith(
      `file:///cache/roast_v7_${roastAudioKey('roast 0')}.mp3`,
      { idempotent: true },
    );
  });

  it('never throws: fetch failures just miss the cache', async () => {
    (Platform as any).OS = 'ios';
    mockFetch.mockRejectedValueOnce(new Error('offline'));
    await expect(prefetchRoastAudio(['x'])).resolves.toBeUndefined();
    expect(takeRoastAudioUri('x')).toBeNull();
  });

  it('degrades gracefully on web blob-URL failures', async () => {
    (Platform as any).OS = 'web';
    mockFetch.mockResolvedValueOnce(okJson({ engine: 'azure', audioBase64: 'SUQz', seconds: 1 }));
    await expect(prefetchRoastAudio(['w1'])).resolves.toBeUndefined();
    // Either cached as a blob URL or skipped — never throws, never a file path.
    const uri = takeRoastAudioUri('w1');
    expect(uri === null || (uri as string).startsWith('blob:')).toBe(true);
  });
});

describe('voice playback', () => {
  it('stops previous playback before starting new audio', async () => {
    (Platform as any).OS = 'ios';
    const first: any = { stopAsync: jest.fn(), unloadAsync: jest.fn(), playAsync: jest.fn(), setOnPlaybackStatusUpdate: jest.fn() };
    const second: any = { stopAsync: jest.fn(), unloadAsync: jest.fn(), playAsync: jest.fn(), setOnPlaybackStatusUpdate: jest.fn() };
    mockedCreateSound.mockResolvedValueOnce({ sound: first }).mockResolvedValueOnce({ sound: second });

    await playVoiceUri('https://r2/a.wav');
    await playVoiceUri('https://r2/b.wav');
    expect(first.stopAsync).toHaveBeenCalled();
    expect(first.unloadAsync).toHaveBeenCalled();

    await stopVoicePlayback();
    expect(second.unloadAsync).toHaveBeenCalled();
  });

  it('unloads and notifies when playback finishes', async () => {
    (Platform as any).OS = 'ios';
    const sound: any = {
      stopAsync: jest.fn().mockResolvedValue(undefined),
      unloadAsync: jest.fn().mockResolvedValue(undefined),
      playAsync: jest.fn().mockResolvedValue(undefined),
      setOnPlaybackStatusUpdate: jest.fn(),
    };
    mockedCreateSound.mockResolvedValueOnce({ sound });
    const onDone = jest.fn();
    await playVoiceUri('https://r2/a.wav', onDone);
    const cb = sound.setOnPlaybackStatusUpdate.mock.calls[0][0];
    cb({ didJustFinish: true });
    expect(sound.unloadAsync).toHaveBeenCalled();
    expect(onDone).toHaveBeenCalled();
  });

  it('forces audible routing and starts explicitly on native', async () => {
    (Platform as any).OS = 'ios';
    const sound: any = {
      stopAsync: jest.fn(),
      unloadAsync: jest.fn(),
      playAsync: jest.fn().mockResolvedValue(undefined),
      setOnPlaybackStatusUpdate: jest.fn(),
    };
    mockedCreateSound.mockResolvedValueOnce({ sound, status: { isLoaded: true } });

    await playVoiceUri('file:///cache/roast_v7_abc.mp3');
    // Silent switch must not mute roasts; earpiece route must not whisper them.
    expect(Audio.setAudioModeAsync).toHaveBeenCalledWith({
      playsInSilentModeIOS: true,
      playThroughEarpieceAndroid: false,
    });
    expect(sound.playAsync).toHaveBeenCalled();
    await stopVoicePlayback();
  });

  it('skips the audio-mode call on web (no such gate in browsers)', async () => {
    (Platform as any).OS = 'web';
    const sound: any = {
      stopAsync: jest.fn(),
      unloadAsync: jest.fn(),
      playAsync: jest.fn().mockResolvedValue(undefined),
      setOnPlaybackStatusUpdate: jest.fn(),
    };
    mockedCreateSound.mockResolvedValueOnce({ sound, status: { isLoaded: true } });

    await playVoiceUri('blob:roast');
    expect(Audio.setAudioModeAsync).not.toHaveBeenCalled();
    expect(sound.playAsync).toHaveBeenCalled();
    await stopVoicePlayback();
  });

  it('throws a clear error when the sound fails to load', async () => {
    (Platform as any).OS = 'ios';
    const sound: any = {
      stopAsync: jest.fn(),
      unloadAsync: jest.fn(),
      playAsync: jest.fn(),
      setOnPlaybackStatusUpdate: jest.fn(),
    };
    mockedCreateSound.mockResolvedValueOnce({ sound, status: { isLoaded: false } });

    await expect(playVoiceUri('file:///cache/broken.mp3')).rejects.toThrow(/failed to load/);
    expect(sound.playAsync).not.toHaveBeenCalled();
  });
});

describe('voice recording', () => {
  it('native recording needs mic permission and returns a stoppable asset', async () => {
    mockedRequestPerms.mockResolvedValueOnce({ status: 'denied' });
    await expect(startNativeRecording()).rejects.toThrow(/permission/i);

    mockedRequestPerms.mockResolvedValueOnce({ status: 'granted' });
    const recording: any = {
      stopAndUnloadAsync: jest.fn(),
      getURI: jest.fn().mockReturnValue('file:///cache/r.m4a'),
    };
    (Audio.Recording.createAsync as jest.Mock).mockResolvedValueOnce({ recording });
    const rec = await startNativeRecording();
    const asset = await rec.stop();
    expect(asset).toMatchObject({ uri: 'file:///cache/r.m4a', mimeType: 'audio/mp4' });
  });

  it('web recording throws a clear error when the browser lacks support', async () => {
    const nav = (globalThis as any).navigator;
    const MR = (globalThis as any).MediaRecorder;
    delete (globalThis as any).navigator;
    delete (globalThis as any).MediaRecorder;
    try {
      await expect(startWebRecording()).rejects.toThrow(/not supported/);
    } finally {
      if (nav !== undefined) (globalThis as any).navigator = nav;
      if (MR !== undefined) (globalThis as any).MediaRecorder = MR;
    }
  });

  it('webm converts to 16kHz wav when the browser can decode', async () => {
    const pcm = new Float32Array([0, 0.5, -0.5, 0.25]);
    (globalThis as any).AudioContext = jest.fn().mockImplementation(() => ({
      decodeAudioData: jest.fn().mockResolvedValue({ duration: pcm.length / 16000 }),
      close: jest.fn().mockResolvedValue(undefined),
    }));
    (globalThis as any).OfflineAudioContext = jest.fn().mockImplementation(() => ({
      createBufferSource: jest.fn().mockReturnValue({ buffer: null, connect: jest.fn(), start: jest.fn() }),
      destination: {},
      startRendering: jest.fn().mockResolvedValue({ getChannelData: () => pcm }),
    }));
    try {
      const out = await webmToWav16k(new Blob(['fake-webm'], { type: 'audio/webm' }));
      expect(out.type).toBe('audio/wav');
      const buf = new Uint8Array(await out.arrayBuffer());
      const head = String.fromCharCode(...buf.slice(0, 4));
      const fmt = String.fromCharCode(...buf.slice(36, 40));
      expect(head).toBe('RIFF');
      expect(fmt).toBe('data');
      // 16kHz mono 16-bit header check
      const view = new DataView(buf.buffer);
      expect(view.getUint32(24, true)).toBe(16000);
      expect(view.getUint16(22, true)).toBe(1);
    } finally {
      delete (globalThis as any).AudioContext;
      delete (globalThis as any).OfflineAudioContext;
    }
  });

  it('webm passes through untouched when the browser cannot decode', async () => {
    const input = new Blob(['fake-webm'], { type: 'audio/webm' });
    const out = await webmToWav16k(input);
    expect(out.type).toBe('audio/webm');
  });

  it('web recording captures microphone audio into a blob asset', async () => {
    const tracks = [{ stop: jest.fn() }];
    const fakeMR: any = function (this: any) {
      this.chunks = [];
      this.start = () => this.onstart?.();
      this.stop = () => this.onstop?.();
    };
    (globalThis as any).MediaRecorder = fakeMR;
    (globalThis as any).navigator = { mediaDevices: { getUserMedia: jest.fn().mockResolvedValue({ getTracks: () => tracks }) } };
    (global as any).URL.createObjectURL = jest.fn().mockReturnValue('blob:voice');

    const rec = await startWebRecording();
    const asset = await rec.stop();
    expect(asset.mimeType).toBe('audio/webm');
    expect(asset.uri).toBe('blob:voice');
    expect(tracks[0].stop).toHaveBeenCalled();

    delete (globalThis as any).navigator;
    delete (globalThis as any).MediaRecorder;
  });
});
