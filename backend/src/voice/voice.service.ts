import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AudioService } from '../audio/audio.service';
import { RedisService } from '../common/redis/redis.service';
import {
  buildAzureSpeakSsml,
  resolveRoastVoice,
  resolveSpeechConfig,
  ROAST_VOICE_STYLE,
  SAVAGE_VOICE_STYLE,
  ROAST_STYLE_DEGREE,
} from './azure-speech';

// Re-exported so existing importers (voice.service.spec.ts, any external
// callers) keep working after the move to azure-speech.ts.
export {
  buildAzureSpeakSsml,
  resolveRoastVoice,
  resolveSpeechConfig,
  parseDialogueTurns,
  buildAzureDialogueSsml,
  ROAST_VOICE_STYLE,
  SAVAGE_VOICE_STYLE,
  ROAST_STYLE_DEGREE,
  DEFAULT_ROAST_VOICE,
} from './azure-speech';
export type { SpeechConfig, DialogueTurn } from './azure-speech';

export interface SpeakResult {
  engine: 'gemini' | 'azure';
  audioUrl?: string;
  audioBase64?: string;
  mimeType?: string;
  seconds: number;
}

/**
 * Optional delivery for read-aloud (mirrors lib/voice-service.ts SpeakOptions).
 * Numeric only — validated/clamped into SSML below, never concatenated raw.
 */
export interface SpeakProsody {
  pitch?: number;
  volume?: number;
}

export interface SpeakOptions {
  preset?: 'tutor' | 'roast' | string;
  prosody?: SpeakProsody;
  /** Frustration tier driving roast style escalation (2 roast, 3 savage). */
  tier?: number;
}

/**
 * Frustrated-peer preset for the practice roast ONLY.
 *  - pitch -5% — slight drop for authority; clamped ≤ 0 (never sing-song up).
 *  - volume 95 — flat, slightly under, not a shout.
 * No speed knob exists: the voice runs at its natural pace (a rate
 * parameter kept making the roast sound rushed, so it was removed).
 * Tutor read-aloud sends no opts and is untouched (Gemini warm path).
 */
export const ROAST_PROSODY = { pitch: -5, volume: 95 } as const;
export const TUTOR_PROSODY = { pitch: 0, volume: 100 } as const;

export function isRoastSpeak(opts?: SpeakOptions): boolean {
  return (opts?.preset || '').toString().toLowerCase() === 'roast';
}

/**
 * Roast style escalation: everyday wrongs get the dry `unfriendly` read,
 * savage-tier streaks (meter ≥ 91) get full `angry`. Anything but tier ≥ 3
 * falls back to unfriendly — never breaks on junk input.
 */
export function resolveRoastStyle(opts?: SpeakOptions): string {
  return (opts?.tier ?? 2) >= 3 ? SAVAGE_VOICE_STYLE : ROAST_VOICE_STYLE;
}

function clampNum(n: number, min: number, max: number): number {
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

/** One-line transport diagnosis: undici's "fetch failed" alone never says why. */
function ttsCause(e: any): string {
  const cause = (e?.cause || {}) as any;
  const code = cause.code || e?.code || e?.name || 'unknown';
  const host = cause.host || cause.hostname || '';
  return host ? `${code} (host ${host})` : String(code);
}

/**
 * Resolve the effective prosody for one speak call. Roast clamps are
 * deliberately tight (pitch ≤ 0) so a client bug can't reproduce the
 * slow/upward childish delivery. Speed is not a parameter at all.
 */
export function resolveSpeakProsody(opts?: SpeakOptions): { pitch: number; volume: number } {
  const roast = isRoastSpeak(opts);
  const bar = opts?.prosody || {};
  if (roast) {
    return {
      pitch: clampNum(typeof bar.pitch === 'number' ? bar.pitch : ROAST_PROSODY.pitch, -20, 0),
      volume: clampNum(typeof bar.volume === 'number' ? bar.volume : ROAST_PROSODY.volume, 50, 100),
    };
  }
  return {
    pitch: clampNum(typeof bar.pitch === 'number' ? bar.pitch : TUTOR_PROSODY.pitch, -50, 50),
    volume: clampNum(typeof bar.volume === 'number' ? bar.volume : TUTOR_PROSODY.volume, 0, 100),
  };
}

const MAX_TRANSCRIBE_BYTES = 10 * 1024 * 1024;
const MAX_SPEAK_CHARS = 2000;
// STT is pricier per call than chat: 20 transcriptions per rate window.
const MAX_TRANSCRIBE_PER_WINDOW = 20;

export interface MaiConfig {
  key: string;
  resource: string;
  model: string;
}

/**
 * Resolves Azure fast-transcription (MAI) credentials — the same endpoint
 * Mimo uses. The legacy short-audio STT URL 404s on these resources, so it
 * is no longer used; this is the only Azure STT path. The multi-service
 * embedding key authorizes Speech too, and billing stays on our own
 * `semestra` resource (proven live with a 415 probe).
 */
export function resolveMaiConfig(config: ConfigService): MaiConfig {
  const pick = (name: string) => config.get<string>(name) || process.env[name] || '';
  const key = pick('AZURE_MAI_KEY') || pick('AZURE_SPEECH_KEY') || pick('AZURE_EMBEDDING_API_KEY');
  const endpoint = pick('AZURE_SPEECH_ENDPOINT') || pick('AZURE_EMBEDDING_ENDPOINT');
  const host = endpoint.includes('//') ? endpoint.split('//')[1].split('/')[0] : '';
  const resource = pick('AZURE_MAI_RESOURCE') || pick('AZURE_SPEECH_RESOURCE') || (host ? host.split('.')[0] : '');
  const model = pick('AZURE_MAI_MODEL') || 'MAI-Transcribe-2';
  if (!key || !resource) {
    throw new BadRequestException(
      'Voice is not set up yet. Add AZURE_EMBEDDING_API_KEY (or AZURE_MAI_KEY) to the server .env.',
    );
  }
  return { key, resource, model };
}

@Injectable()
export class VoiceService {
  private readonly logger = new Logger(VoiceService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly redis: RedisService,
    private readonly audio: AudioService,
  ) {}

  private async transcribeViaGemini(buffer: Buffer, mimeType: string): Promise<string> {
    const apiKey = this.config.get<string>('GEMINI_API_KEY') || process.env.GEMINI_API_KEY || '';
    if (!apiKey) throw new Error('GEMINI_API_KEY missing');
    const model = this.config.get<string>('GEMINI_STT_MODEL') || process.env.GEMINI_STT_MODEL || 'gemini-3.5-transcribe';
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: { 'x-goog-api-key': apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: 'Transcribe this student voice note verbatim. Output only the transcript, no commentary.' },
                { inlineData: { mimeType, data: Buffer.from(buffer).toString('base64') } },
              ],
            },
          ],
          generationConfig: { responseMimeType: 'text/plain', maxOutputTokens: 1024, temperature: 0 },
        }),
        signal: AbortSignal.timeout(60000),
      },
    );
    if (!res.ok) throw new Error(`Gemini STT ${res.status}: ${(await res.text()).slice(0, 150)}`);
    const data = (await res.json()) as any;
    // Dedicated Transcribe models return the transcript under
    // parts[].audioTranscription.text (classic models use parts[].text).
    const text = String(
      data?.candidates?.[0]?.content?.parts
        ?.map((part: any) => part?.text || part?.audioTranscription?.text || '')
        .join('') || '',
    ).trim();
    return text;
  }

  /**
   * Azure fast-transcription fallback (MAI-Transcribe-2) — the same endpoint
   * Mimo uses. Multipart shape mirrors apps/voice-orb/server.js; single-user
   * voice notes get no speaker prefixes (unlike Mimo's rooms).
   */
  private async transcribeViaMai(buffer: Buffer, contentType: string, mai: MaiConfig): Promise<string> {
    const ext =
      contentType.includes('mpeg') || contentType.includes('mp3') ? 'mp3'
      : contentType.includes('webm') ? 'webm'
      : contentType.includes('ogg') || contentType.includes('opus') ? 'ogg'
      : contentType.includes('mp4') || contentType.includes('m4a') ? 'm4a'
      : contentType.includes('flac') ? 'flac'
      : 'wav';
    const boundary = `----semestra${Math.random().toString(16).slice(2)}`;
    const definition = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="definition"\r\n\r\n` +
        JSON.stringify({
          locales: ['en-US'],
          profanityFilterMode: 'Masked',
          enhancedMode: { enabled: true, model: mai.model },
        }) +
        '\r\n',
    );
    const head = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="audio"; filename="audio.${ext}"\r\nContent-Type: ${contentType}\r\n\r\n`,
    );
    const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
    let res: Response;
    try {
      res = await fetch(
        `https://${mai.resource}.cognitiveservices.azure.com/speechtotext/transcriptions:transcribe?api-version=2025-10-15`,
        {
          method: 'POST',
          headers: {
            'Ocp-Apim-Subscription-Key': mai.key,
            'Content-Type': `multipart/form-data; boundary=${boundary}`,
          },
          body: new Uint8Array(Buffer.concat([definition, head, buffer, tail])),
        },
      );
    } catch (e: any) {
      this.logger.error(`MAI STT request failed: ${e?.message || e}`);
      throw new BadRequestException('Voice service is unreachable. Please type your question instead.');
    }
    if (!res.ok) {
      this.logger.warn(`MAI STT rejected (${res.status}) for ${contentType}`);
      const err = new Error(`MAI STT ${res.status}`) as any;
      err.status = res.status;
      throw err;
    }
    const data = (await res.json()) as any;
    const phrases = data?.phrases || data?.combinedPhrases || [];
    const text = phrases
      .map((p: any) => String(p?.text || '').trim())
      .filter(Boolean)
      .join(' ')
      .trim() || String(data?.text || '').trim();
    return text;
  }

  async transcribe(userId: string, buffer: Buffer, mimeType: string): Promise<{ text: string }> {
    if (!buffer?.length) throw new BadRequestException('Attach an audio recording.');
    if (buffer.length > MAX_TRANSCRIBE_BYTES) {
      throw new BadRequestException('Recording too long — keep voice notes under a minute.');
    }
    const rlCount = await this.redis.incrementRateLimit(`voice-stt:${userId}`);
    if (rlCount > MAX_TRANSCRIBE_PER_WINDOW) {
      throw new HttpException(
        'Too many voice notes in a row. Please wait a moment.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const contentType = (mimeType || '').split(';')[0].trim() || 'audio/wav';
    // Primary: dedicated Gemini transcription model (GA, 2.6% WER) — same
    // key family as TTS, no new credentials.
    try {
      const text = await this.transcribeViaGemini(buffer, contentType);
      if (text) return { text };
      throw new BadRequestException('I could not hear anything in that recording. Try again, closer to the mic.');
    } catch (e: any) {
      if (e instanceof BadRequestException && /could not hear/i.test(e.message)) throw e;
      this.logger.warn(`Gemini STT failed (${e?.message || e}), trying MAI fallback`);
    }
    // Fallback: Azure fast-transcription (MAI) — the endpoint Mimo uses.
    // The legacy short-audio STT URL is retired (404s), so it is gone.
    let text = '';
    try {
      text = await this.transcribeViaMai(buffer, contentType, resolveMaiConfig(this.config));
    } catch (e: any) {
      if (e?.status === 401 || e?.status === 403) {
        throw new BadRequestException('Voice key is invalid. Please type your question instead.');
      }
      throw new BadRequestException('Could not transcribe that recording. Please type your question instead.');
    }
    if (!text) {
      throw new BadRequestException('I could not hear anything in that recording. Try again, closer to the mic.');
    }
    return { text };
  }

  async speak(userId: string | null, text: string, opts?: SpeakOptions): Promise<SpeakResult> {
    // Strip markdown that sounds wrong read aloud, but keep > so math like
    // x > 5 survives (SSML-escaping below makes it safe).
    const clean = (text || '').replace(/[#*`_|]/g, '').replace(/\s+/g, ' ').trim();
    if (!clean) throw new BadRequestException('Nothing to read aloud.');
    if (clean.length > MAX_SPEAK_CHARS) {
      throw new BadRequestException('Reply too long to read aloud — ask for a shorter summary first.');
    }
    const roast = isRoastSpeak(opts);
    const prosody = resolveSpeakProsody(opts);
    const style = roast ? resolveRoastStyle(opts) : undefined;
    // Primary (tutor only): the warm Gemini tutor voice (already styled + R2-hosted).
    //
    // ROAST ROUTES STRAIGHT TO AZURE — deliberately. Gemini's speaking
    // voice is `Sulafat` (audio.service.ts) under a fixed "warm, cheerful,
    // natural tone, like a friendly Kenyan tutor" prompt with no pitch
    // controls. That timbre + style IS the reported childish-slow delivery;
    // a style-prompt variant alone can't deterministically make it a dry
    // frustrated peer (and no drier Gemini voice is configured in env).
    // Azure SSML pitch-down with no speed control is the only path where
    // "natural pace, pitch-down, no warmth lift" is exact and testable.
    // Roast audio is ephemeral too, so the inline base64 reply (no R2
    // write/quota burn) is the right shape. General tutor read-aloud is
    // untouched.
    if (!roast) {
      try {
        const g = await this.audio.speak({ text: clean.slice(0, 4000), userId });
        return { engine: 'gemini', audioUrl: g.audioUrl, seconds: g.seconds };
      } catch (e: any) {
        this.logger.warn(`Gemini TTS unavailable, falling back to Azure: ${e?.message || e}`);
      }
    } else {
      this.logger.log(
        `roast speak → Azure pitch=${prosody.pitch}% volume=${prosody.volume}% voice=${resolveRoastVoice(this.config)} style=${style}`,
      );
    }
    // Azure Speech TTS, returned inline (voice replies are
    // ephemeral — no R2 write, no quota burn). Roast gets its own character
    // voice (Guy, not the calm tutor voice) with an annoyed expressive
    // style; tutor fallback gets the identical plain SSML as before. A
    // custom AZURE_ROAST_VOICE may not support the style, so a 400 retries
    // once without it rather than failing the roast.
    const speech = resolveSpeechConfig(this.config);
    const voice = roast ? resolveRoastVoice(this.config) : speech.voice;
    // Full-band MP3 for neural voices: 16kHz/32kbps (the lowest tier)
    // sounded robotic and telephone-like — no treble, heavy artifacts.
    // 24kHz/96kbps keeps a ≤200-char roast under ~200KB for the prefetch cache.
    const ttsHeaders = {
      'Ocp-Apim-Subscription-Key': speech.key,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'audio-24khz-96kbitrate-mono-mp3',
    };
    let ttsHost = speech.ttsUrl;
    try {
      ttsHost = new URL(speech.ttsUrl).host;
    } catch {
      /* keep the raw URL */
    }
    const postTts = async (ssml: string): Promise<Response> => {
      for (let attempt = 1; attempt <= 2; attempt++) {
        try {
          return await fetch(speech.ttsUrl, { method: 'POST', headers: ttsHeaders, body: ssml });
        } catch (e: any) {
          const detail = `attempt ${attempt}/2 → ${ttsHost}: ${e?.message || e} [${ttsCause(e)}]`;
          if (attempt === 1) {
            // Transient egress blips are common and synthesis is idempotent,
            // so one quick retry beats failing the roast into silence.
            this.logger.warn(`Azure TTS request failed (${detail}), retrying once...`);
            await new Promise((r) => setTimeout(r, 300));
            continue;
          }
          this.logger.error(`Azure TTS request failed (${detail})`);
          throw new BadRequestException('Read-aloud is unavailable right now.');
        }
      }
      throw new BadRequestException('Read-aloud is unavailable right now.'); // unreachable
    };
    let res = await postTts(
      buildAzureSpeakSsml(voice, clean, prosody, style, ROAST_STYLE_DEGREE),
    );
    if (!res.ok && res.status === 400 && roast) {
      this.logger.warn('Azure TTS rejected roast style (400), retrying without it');
      res = await postTts(buildAzureSpeakSsml(voice, clean, prosody));
    }
    if (!res.ok) {
      this.logger.warn(`Azure TTS rejected (${res.status})`);
      throw new BadRequestException('Read-aloud is unavailable right now.');
    }
    const bytes = Buffer.from(await res.arrayBuffer());
    this.logger.debug(
      `Azure TTS ok: ${bytes.length} bytes ${res.headers?.get?.('content-type') || ''} roast=${roast}`,
    );
    return {
      engine: 'azure',
      audioBase64: bytes.toString('base64'),
      mimeType: 'audio/mpeg',
      seconds: Math.max(1, Math.round(clean.length / 15)),
    };
  }
}
