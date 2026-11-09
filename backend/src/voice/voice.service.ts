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

export interface SpeechConfig {
  key: string;
  sttUrl: string;
  ttsUrl: string;
  voice: string;
}

export interface SpeakResult {
  engine: 'gemini' | 'azure';
  audioUrl?: string;
  audioBase64?: string;
  mimeType?: string;
  seconds: number;
}

const MAX_TRANSCRIBE_BYTES = 10 * 1024 * 1024;
const MAX_SPEAK_CHARS = 2000;
// STT is pricier per call than chat: 20 transcriptions per rate window.
const MAX_TRANSCRIBE_PER_WINDOW = 20;

/**
 * Resolves Azure Speech credentials. Dedicated AZURE_SPEECH_KEY/ENDPOINT win;
 * otherwise the Azure AI Services key already in .env is reused (it
 * authorizes Speech too when the resource is multi-service). Throws a
 * student-safe error when neither is configured.
 */
export function resolveSpeechConfig(config: ConfigService): SpeechConfig {
  const key =
    config.get<string>('AZURE_SPEECH_KEY') ||
    process.env.AZURE_SPEECH_KEY ||
    config.get<string>('AZURE_EMBEDDING_API_KEY') ||
    process.env.AZURE_EMBEDDING_API_KEY ||
    '';
  const endpoint =
    config.get<string>('AZURE_SPEECH_ENDPOINT') ||
    process.env.AZURE_SPEECH_ENDPOINT ||
    config.get<string>('AZURE_EMBEDDING_ENDPOINT') ||
    process.env.AZURE_EMBEDDING_ENDPOINT ||
    '';
  const region = config.get<string>('AZURE_SPEECH_REGION') || process.env.AZURE_SPEECH_REGION || '';
  const voice =
    config.get<string>('AZURE_SPEECH_VOICE') ||
    process.env.AZURE_SPEECH_VOICE ||
    'en-US-JennyNeural';

  if (!key) {
    throw new BadRequestException(
      'Voice is not set up yet. Add AZURE_SPEECH_KEY (or a multi-service Azure key) to the server .env.',
    );
  }
  let sttUrl = '';
  let ttsUrl = '';
  if (region) {
    sttUrl = `https://${region}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=en-US`;
    ttsUrl = `https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`;
  } else if (endpoint) {
    const origin = endpoint.replace(/\/+$/, '').replace(/\/openai\/v\d+\/?$/, '');
    sttUrl = `${origin}/speech/recognition/conversation/cognitiveservices/v1?language=en-US`;
    ttsUrl = `${origin}/cognitiveservices/v1`;
  } else {
    throw new BadRequestException(
      'Voice is not set up yet. Add AZURE_SPEECH_REGION or AZURE_SPEECH_ENDPOINT to the server .env.',
    );
  }
  return { key, sttUrl, ttsUrl, voice };
}

function escapeSsml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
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
    const model = this.config.get<string>('GEMINI_STT_MODEL') || process.env.GEMINI_STT_MODEL || 'gemini-2.0-flash';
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
    const text = String(
      data?.candidates?.[0]?.content?.parts?.map((part: any) => part?.text || '').join('') || '',
    ).trim();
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
    // Primary: Gemini (same key family as TTS — no new credentials). The
    // legacy Azure short-audio URL 404s on this resource (zero successes);
    // Azure stays as fallback only.
    try {
      const text = await this.transcribeViaGemini(buffer, contentType);
      if (text) return { text };
      throw new BadRequestException('I could not hear anything in that recording. Try again, closer to the mic.');
    } catch (e: any) {
      if (e instanceof BadRequestException && /could not hear/i.test(e.message)) throw e;
      this.logger.warn(`Gemini STT failed (${e?.message || e}), trying Azure fallback`);
    }
    const speech = resolveSpeechConfig(this.config);
    let res: Response;
    try {
      res = await fetch(speech.sttUrl, {
        method: 'POST',
        headers: {
          'Ocp-Apim-Subscription-Key': speech.key,
          'Content-Type': contentType,
          Accept: 'application/json',
        },
        body: new Uint8Array(buffer),
      });
    } catch (e: any) {
      this.logger.error(`STT request failed: ${e?.message || e}`);
      throw new BadRequestException('Voice service is unreachable. Please type your question instead.');
    }
    if (!res.ok) {
      this.logger.warn(`STT rejected (${res.status}) for ${contentType}`);
      throw new BadRequestException(
        res.status === 401 || res.status === 403
          ? 'Voice key is invalid. Please type your question instead.'
          : 'Could not transcribe that recording. Please type your question instead.',
      );
    }
    const data = (await res.json()) as any;
    const text = String(data?.DisplayText || '').trim();
    if (!text) {
      throw new BadRequestException('I could not hear anything in that recording. Try again, closer to the mic.');
    }
    return { text };
  }

  async speak(userId: string | null, text: string): Promise<SpeakResult> {
    // Strip markdown that sounds wrong read aloud, but keep > so math like
    // x > 5 survives (SSML-escaping below makes it safe).
    const clean = (text || '').replace(/[#*`_|]/g, '').replace(/\s+/g, ' ').trim();
    if (!clean) throw new BadRequestException('Nothing to read aloud.');
    if (clean.length > MAX_SPEAK_CHARS) {
      throw new BadRequestException('Reply too long to read aloud — ask for a shorter summary first.');
    }
    // Primary: the warm Gemini tutor voice (already styled + R2-hosted).
    try {
      const g = await this.audio.speak({ text: clean.slice(0, 4000), userId });
      return { engine: 'gemini', audioUrl: g.audioUrl, seconds: g.seconds };
    } catch (e: any) {
      this.logger.warn(`Gemini TTS unavailable, falling back to Azure: ${e?.message || e}`);
    }
    // Fallback: Azure Speech TTS, returned inline (voice replies are
    // ephemeral — no R2 write, no quota burn).
    const speech = resolveSpeechConfig(this.config);
    const ssml =
      `<speak version='1.0' xml:lang='en-US'><voice name='${speech.voice}'>` +
      `${escapeSsml(clean)}</voice></speak>`;
    let res: Response;
    try {
      res = await fetch(speech.ttsUrl, {
        method: 'POST',
        headers: {
          'Ocp-Apim-Subscription-Key': speech.key,
          'Content-Type': 'application/ssml+xml',
          'X-Microsoft-OutputFormat': 'audio-16khz-32kbitrate-mono-mp3',
        },
        body: ssml,
      });
    } catch (e: any) {
      this.logger.error(`Azure TTS request failed: ${e?.message || e}`);
      throw new BadRequestException('Read-aloud is unavailable right now.');
    }
    if (!res.ok) {
      this.logger.warn(`Azure TTS rejected (${res.status})`);
      throw new BadRequestException('Read-aloud is unavailable right now.');
    }
    const bytes = Buffer.from(await res.arrayBuffer());
    return {
      engine: 'azure',
      audioBase64: bytes.toString('base64'),
      mimeType: 'audio/mpeg',
      seconds: Math.max(1, Math.round(clean.length / 15)),
    };
  }
}
