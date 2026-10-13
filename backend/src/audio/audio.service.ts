import { BadRequestException, Injectable, Logger, ConflictException, HttpException, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { estimateCostKes } from '../ai/model-pricing';
import { SupabaseService } from '../supabase/supabase.service';
import { R2Service } from '../storage/r2.service';
import { AiGatewayService } from '../ai/ai-gateway.service';

/**
 * Audio generation (Oct 10) — Gemini TTS behind a provider seam.
 *
 * Beta rules (user's call): one podcast at a time per user, 15 min max,
 * natural multi-speaker delivery. Single-voice /speak is uncapped except by
 * input length. Everything lands in R2 + ai_usage_logs (attributed — the
 * embedding NULL-user lesson).
 *
 * Cost: Flash Preview TTS $0.50/$10.00 per 1M tokens, audio ≈ 25 tok/sec,
 * so a 15-min podcast ≈ 23k output tokens ≈ $0.23 (chunked into ~5 requests
 * because Gemini caps output at ~8k tokens ≈ 6 min per call). Free-tier key
 * covers testing; paid key before real student data (training-use rule).
 */
@Injectable()
export class AudioService {
  private readonly logger = new Logger(AudioService.name);
  private readonly apiKey: string;
  private readonly ttsModel: string;
  private readonly speakVoice: string;
  private readonly hostVoice: string;
  private readonly tutorVoice: string;

  /** One podcast at a time per user (single instance; fine for beta). */
  private readonly podcastActive = new Set<string>();

  /** Beta quota: 2 SUCCESSFUL episodes per user per day (EAT). Failures
   *  never write rows, so they never consume quota — only `ready` counts. */
  private static readonly DAILY_LIMIT = 2;

  /** Midnight Nairobi (UTC+3, no DST) as an ISO instant for created_at >= . */
  private nairobiDayStartISO(): string {
    const now = new Date();
    const eat = new Date(now.getTime() + 3 * 3600 * 1000);
    const startUtcMs =
      Date.UTC(eat.getUTCFullYear(), eat.getUTCMonth(), eat.getUTCDate()) - 3 * 3600 * 1000;
    return new Date(startUtcMs).toISOString();
  }

  private async assertDailyQuota(userId: string): Promise<void> {
    const { count, error } = await this.supabase
      .getClient()
      .from('podcasts')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('status', 'ready')
      .gte('created_at', this.nairobiDayStartISO());
    if (error) {
      this.logger.warn(`quota check failed (fail-open): ${error.message}`);
      return;
    }
    if ((count ?? 0) >= AudioService.DAILY_LIMIT) {
      throw new HttpException(
        'Daily limit reached — 2 episodes per day in beta. Come back tomorrow.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /** ~850 chars/min spoken → 15 min ≈ 12,750 chars of script. Capped at
   *  13,000 so a full episode lands at ~15 min without overrunning. */
  private static readonly MAX_PODCAST_SCRIPT_CHARS = 13000;
  private static readonly MAX_PODCAST_SOURCE_CHARS = 15000;
  /** Gemini TTS caps output at ~8,192 tokens ≈ 327s of audio per request
   *  (~4,650 spoken chars) — that was the hard ~6-minute wall. Kept well
   *  under it so /speak never truncates the tail. */
  private static readonly MAX_SPEAK_CHARS = 4500;
  /** Per-request audio chunk for dialogue synthesis: 3,000 chars ≈ 3.5 min
   *  spoken ≈ 5,250 audio tokens — comfortably under the 8k output cap.
   *  Chunks are split on Host:/Tutor: line boundaries and stitched back
   *  into one WAV, so duration is bounded only by MAX_PODCAST_SCRIPT_CHARS. */
  private static readonly DIALOGUE_CHUNK_CHARS = 3000;
  /** 350ms of silence between stitched chunks (24kHz, 16-bit, mono). */
  private static readonly CHUNK_GAP_BYTES = Math.round(24000 * 2 * 0.35);

  constructor(
    private readonly config: ConfigService,
    private readonly supabase: SupabaseService,
    private readonly r2: R2Service,
    private readonly aiGateway: AiGatewayService,
  ) {
    this.apiKey = this.config.get<string>('GEMINI_API_KEY') ?? '';
    this.ttsModel =
      this.config.get<string>('GEMINI_TTS_MODEL') ?? 'gemini-2.5-flash-preview-tts';
    // Sulafat = warm, Laomedeia = upbeat (Gemini prebuilt voices). Override
    // via env after the listening test picks the Semestra voice.
    this.speakVoice = this.config.get<string>('GEMINI_TTS_VOICE') ?? 'Sulafat';
    this.hostVoice = this.config.get<string>('GEMINI_PODCAST_HOST_VOICE') ?? 'Laomedeia';
    this.tutorVoice = this.config.get<string>('GEMINI_PODCAST_TUTOR_VOICE') ?? 'Sulafat';

    if (!this.apiKey) {
      this.logger.error(
        'GEMINI_API_KEY is missing — /audio/* will 400 until it is set (server .env only, never git).',
      );
    } else {
      this.logger.log(`Gemini TTS ready — model "${this.ttsModel}", speak voice "${this.speakVoice}"`);
    }
  }

  // ─── Public: single voice ──────────────────────────────────────────────

  async speak(input: {
    text: string;
    userId?: string | null;
    unitId?: string;
    voice?: string;
  }): Promise<{ audioUrl: string; key: string; seconds: number }> {
    const text = (input.text || '').trim();
    if (!text) throw new BadRequestException('Text is required');
    if (text.length > AudioService.MAX_SPEAK_CHARS) {
      throw new BadRequestException(
        `Text too long (${text.length} chars, max ${AudioService.MAX_SPEAK_CHARS}). Split it or use the podcast endpoint.`,
      );
    }
    this.assertConfigured();

    const styled = `Say in a warm, cheerful, natural tone, like a friendly Kenyan tutor (never robotic): ${text}`;
    const audio = await this.synthesizeSingle(styled, input.voice || this.speakVoice);

    const seconds = this.estimateSeconds(text);
    const fileName = `speak_${Date.now()}.wav`;
    const uploaded = await this.r2.uploadFile(audio.buffer, {
      unitId: input.unitId || 'audio',
      fileName,
      contentType: audio.mimeType,
    });

    await this.logUsage({
      feature: 'tts_speak',
      inputTokens: Math.ceil(text.length / 4),
      outputTokens: seconds * 25,
      latencyMs: audio.latencyMs,
      userId: input.userId,
    });

    return { audioUrl: uploaded.publicUrl, key: uploaded.key, seconds };
  }

  // ─── Public: podcast beta (1 at a time, 10 min) ────────────────────────

  async podcastBeta(input: {
    userId: string;
    text?: string;
    fileId?: string;
    unitId?: string;
    title?: string;
  }): Promise<{ audioUrl: string; key: string; seconds: number; scriptChars: number; id: string }> {
    if (!input.userId) throw new BadRequestException('userId is required (beta tracks one podcast per user)');
    // Quota first (cheap DB check), then the concurrency lock. Only `ready`
    // rows count — a failed cook writes nothing, so it costs nothing.
    await this.assertDailyQuota(input.userId);
    if (this.podcastActive.has(input.userId)) {
      throw new ConflictException(
        'Your podcast is still cooking — one at a time in beta. Try again in a couple of minutes.',
      );
    }
    this.assertConfigured();
    this.podcastActive.add(input.userId);
    const startTime = Date.now();

    try {
      // Re-check under the lock: two taps at once both pass the first check,
      // the lock serializes them, and the loser sees the winner's row here.
      await this.assertDailyQuota(input.userId);
      // Resolve source text: direct text wins, else the file's extracted text.
      let source = (input.text || '').trim();
      let sourceTitle = (input.title || '').trim() || 'Untitled episode';
      if (!source && input.fileId) {
        const file = await this.supabase.getFileById(input.fileId);
        source = ((file as any)?.extracted_text || '').trim();
        sourceTitle = (file as any)?.title || sourceTitle;
        if (!source) {
          throw new BadRequestException(
            'That file has no extracted text yet — wait for processing to finish, then retry.',
          );
        }
      }
      if (!source) throw new BadRequestException('Provide text or a processed fileId');
      if (source.length > AudioService.MAX_PODCAST_SOURCE_CHARS) {
        source = source.slice(0, AudioService.MAX_PODCAST_SOURCE_CHARS);
        this.logger.warn(
          `Podcast source truncated to ${AudioService.MAX_PODCAST_SOURCE_CHARS} chars (15-min cap)`,
        );
      }

      // Script via the cheap text path (Groq first, Azure fallback — free tier).
      const script = await this.buildScript(input.userId, source);
      const scriptCapped =
        script.length > AudioService.MAX_PODCAST_SCRIPT_CHARS
          ? script.slice(0, AudioService.MAX_PODCAST_SCRIPT_CHARS)
          : script;
      const seconds = this.estimateSeconds(scriptCapped);
      if (seconds > 960) {
        this.logger.warn(`Podcast script estimates ${seconds}s — over the 15-min target, trimming`);
      }

      const audio = await this.synthesizeDialogue(scriptCapped);
      const fileName = `podcast_${Date.now()}.wav`;
      const uploaded = await this.r2.uploadFile(audio.buffer, {
        unitId: input.unitId || 'audio',
        fileName,
        contentType: audio.mimeType,
      });

      await this.logUsage({
        feature: 'podcast_beta',
        inputTokens: Math.ceil((source.length + scriptCapped.length) / 4),
        outputTokens: seconds * 25,
        latencyMs: Date.now() - startTime,
        userId: input.userId,
      });

      // Save to the library so the episode survives (beta keeps everything).
      let savedId = '';
      try {
        const { data } = await this.supabase
          .getClient()
          .from('podcasts')
          .insert({
            user_id: input.userId,
            title: sourceTitle.slice(0, 120),
            source_file_id: input.fileId ?? null,
            source_title: sourceTitle.slice(0, 120),
            audio_url: uploaded.publicUrl,
            r2_key: uploaded.key,
            duration_seconds: seconds,
            script_chars: scriptCapped.length,
            status: 'ready',
          })
          .select('id')
          .single();
        savedId = (data as any)?.id ?? '';
      } catch (err) {
        this.logger.warn(`podcast library save failed (non-critical): ${err}`);
      }

      return { audioUrl: uploaded.publicUrl, key: uploaded.key, seconds, scriptChars: scriptCapped.length, id: savedId };
    } finally {
      this.podcastActive.delete(input.userId);
    }
  }

  // ─── Library ───────────────────────────────────────────────────────────

  async listPodcasts(userId: string): Promise<any[]> {
    if (!userId) throw new BadRequestException('userId is required');
    const { data, error } = await this.supabase
      .getClient()
      .from('podcasts')
      .select('id, title, source_title, audio_url, duration_seconds, script_chars, status, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) throw new BadRequestException('Could not load your episodes.');
    return data ?? [];
  }

  async deletePodcast(userId: string, id: string): Promise<void> {
    if (!userId || !id) throw new BadRequestException('userId and id are required');
    const { error } = await this.supabase
      .getClient()
      .from('podcasts')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);
    if (error) throw new BadRequestException('Could not delete that episode.');
  }

  // ─── Script ────────────────────────────────────────────────────────────

  private async buildScript(userId: string, source: string): Promise<string> {
    // Oct 10: jokes brief — one clean, campus-flavored aside per segment max.
    // Never forced, never at the student's expense, never in the recap.
    const prompt =
      'Turn these study notes into a natural 2-speaker podcast script (Host + Tutor), ' +
      'cheerful Kenyan tutor energy, conversational, never robotic. ' +
      'Humor: at most one short, clean, campus-flavored joke or playful aside per segment ' +
      '(matatu, chama, exam-season life), reacting to the MATERIAL — never tease the listener, ' +
      'never force it, keep every joke one line so teaching stays the point. ' +
      'Rules: lines ONLY as "Host: ..." or "Tutor: ..." (nothing else), ' +
      'Host asks and reacts, Tutor explains with one concrete example per idea, ' +
      'end with a 3-point recap (no jokes in the recap). ' +
      'Keep it tight — this must fit ~15 minutes spoken.\n\n' +
      `NOTES:\n${source}`;
    const res: any = await this.aiGateway.complete({
      userId,
      messages: [{ role: 'user', content: prompt }],
      action: 'podcast_script',
      feature: 'podcast_script',
      options: { temperature: 0.7, maxTokens: 4000 },
    });
    const script: string =
      res?.choices?.[0]?.message?.content?.trim() ||
      res?.response?.trim() ||
      '';
    if (!script) throw new BadRequestException('Could not draft the podcast script — try again in a moment.');
    return script;
  }

  // ─── Gemini REST ───────────────────────────────────────────────────────

  private async synthesizeSingle(
    text: string,
    voice: string,
  ): Promise<{ buffer: Buffer; mimeType: string; latencyMs: number }> {
    const startTime = Date.now();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.ttsModel}:generateContent`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'x-goog-api-key': this.apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
        },
      }),
      signal: AbortSignal.timeout(120000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new BadRequestException(`TTS failed (${res.status}): ${body.slice(0, 200)}`);
    }
    return { ...(await this.extractAudio(await res.json())), latencyMs: Date.now() - startTime };
  }

  /**
   * Multi-speaker synthesis, CHUNKED.
   *
   * Gemini TTS caps output at ~8,192 tokens ≈ 6 minutes per request — a
   * single-call 15-min podcast got truncated. We now split the script at
   * Host:/Tutor: line boundaries, synthesize sequentially (order = play
   * order), stitch the raw PCM pieces with a short silence gap, and wrap
   * ONE WAV at the end. Duration is bounded only by MAX_PODCAST_SCRIPT_CHARS.
   */
  private async synthesizeDialogue(
    script: string,
  ): Promise<{ buffer: Buffer; mimeType: string; latencyMs: number }> {
    const startTime = Date.now();
    const chunks = AudioService.splitDialogueScript(script);
    if (chunks.length === 0) throw new BadRequestException('Podcast script is empty.');

    if (chunks.length > 1) {
      this.logger.log(`Podcast script split into ${chunks.length} chunks (~${AudioService.DIALOGUE_CHUNK_CHARS} chars each)`);
    }

    const pcmPieces: Buffer[] = [];
    for (let i = 0; i < chunks.length; i++) {
      if (i > 0) pcmPieces.push(Buffer.alloc(AudioService.CHUNK_GAP_BYTES));
      pcmPieces.push(await this.synthesizeDialogueChunk(chunks[i], i + 1, chunks.length));
    }

    const merged = pcmPieces.length === 1 ? pcmPieces[0] : Buffer.concat(pcmPieces);
    return {
      buffer: this.pcmToWav(merged, 24000, 1, 16),
      mimeType: 'audio/wav',
      latencyMs: Date.now() - startTime,
    };
  }

  /** One request → raw PCM. Strict: stitching requires identical formats. */
  private async synthesizeDialogueChunk(
    text: string,
    index: number,
    total: number,
  ): Promise<Buffer> {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.ttsModel}:generateContent`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'x-goog-api-key': this.apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            parts: [
              {
                text:
                  'Speak EXACTLY this script, matching Host/Tutor lines to their voices, ' +
                  'warm and natural:\n\n' + text,
              },
            ],
          },
        ],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            multiSpeakerVoiceConfig: {
              speakerVoiceConfigs: [
                { speaker: 'Host', voiceConfig: { prebuiltVoiceConfig: { voiceName: this.hostVoice } } },
                { speaker: 'Tutor', voiceConfig: { prebuiltVoiceConfig: { voiceName: this.tutorVoice } } },
              ],
            },
          },
        },
      }),
      signal: AbortSignal.timeout(300000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new BadRequestException(
        `Podcast TTS failed on chunk ${index}/${total} (${res.status}): ${body.slice(0, 200)}`,
      );
    }
    return this.extractPcm(await res.json(), `chunk ${index}/${total}`);
  }

  /**
   * Split a dialogue script into request-sized chunks on Host:/Tutor: line
   * boundaries so speaker identity and sentence flow survive the split.
   * Falls back to sentence boundaries for format-breaking single-block text.
   */
  private static splitDialogueScript(script: string): string[] {
    const max = AudioService.DIALOGUE_CHUNK_CHARS;
    const lines = script.split('\n');
    const chunks: string[] = [];
    let current = '';

    const pushLine = (line: string) => {
      // Pathological single line over the cap: hard-split on word boundaries.
      if (line.length > max) {
        if (current.trim()) {
          chunks.push(current);
          current = '';
        }
        let rest = line;
        while (rest.length > max) {
          const cut = rest.lastIndexOf(' ', max);
          chunks.push(rest.slice(0, cut > 0 ? cut : max));
          rest = rest.slice(cut > 0 ? cut + 1 : max);
        }
        current = rest;
        return;
      }
      if (current && current.length + line.length + 1 > max) {
        chunks.push(current);
        current = line;
      } else {
        current = current ? `${current}\n${line}` : line;
      }
    };

    if (lines.length === 1) {
      // Model ignored the line format — split the block on sentence ends.
      const sentences = script.match(/[^.!?]+[.!?]+\s*|.+$/g) ?? [script];
      for (const s of sentences) pushLine(s.trim());
    } else {
      for (const line of lines) pushLine(line);
    }

    if (current.trim()) chunks.push(current);
    return chunks.filter((c) => c.trim().length > 0);
  }

  /**
   * Extract RAW PCM from a TTS response for stitching. Accepts L16/PCM
   * directly and standard 44-byte-header PCM WAVs; anything else fails fast
   * (concatenating mismatched formats would produce unplayable audio).
   */
  private extractPcm(json: any, where: string): Buffer {
    const parts: any[] = json?.candidates?.[0]?.content?.parts ?? [];
    const inline = parts.find((p) => p?.inlineData?.data);
    if (!inline) {
      throw new BadRequestException(`TTS returned no audio (${where}) — try again in a moment.`);
    }
    const raw = Buffer.from(inline.inlineData.data, 'base64');
    const mime = (inline.inlineData.mimeType || '').toLowerCase();
    if (mime.includes('l16') || mime.includes('pcm')) return raw;
    if (
      mime.includes('wav') &&
      raw.length > 44 &&
      raw.slice(0, 4).toString('ascii') === 'RIFF' &&
      raw.slice(8, 12).toString('ascii') === 'WAVE' &&
      raw.slice(12, 16).toString('ascii') === 'fmt ' &&
      raw.readUInt32LE(16) === 16 &&
      raw.slice(36, 40).toString('ascii') === 'data'
    ) {
      return raw.slice(44);
    }
    throw new BadRequestException(
      `TTS returned unexpected audio format "${mime || 'unknown'}" (${where}) — try again in a moment.`,
    );
  }

  private async extractAudio(json: any): Promise<{ buffer: Buffer; mimeType: string }> {
    const parts: any[] = json?.candidates?.[0]?.content?.parts ?? [];
    const inline = parts.find((p) => p?.inlineData?.data);
    if (!inline) throw new BadRequestException('TTS returned no audio — try again in a moment.');
    const raw = Buffer.from(inline.inlineData.data, 'base64');
    const mime = (inline.inlineData.mimeType || '').toLowerCase();
    // Oct 10 fix: Gemini returns RAW PCM (L16 @ 24kHz, mono) — no RIFF header.
    // Saving it as .wav produced unplayable files (21MB that nothing opens).
    // Wrap in a WAV container so browsers + expo-av play it.
    if (mime.includes('l16') || mime.includes('pcm') || (!mime.includes('wav') && !mime.includes('mpeg'))) {
      return { buffer: this.pcmToWav(raw, 24000, 1, 16), mimeType: 'audio/wav' };
    }
    return { buffer: raw, mimeType: inline.inlineData.mimeType || 'audio/wav' };
  }

  /**
   * Wrap raw 16-bit PCM in a 44-byte WAV (RIFF) header.
   * Gemini TTS emits mono 24kHz — params default to that.
   */
  private pcmToWav(pcm: Buffer, sampleRate = 24000, channels = 1, bitsPerSample = 16): Buffer {
    const header = Buffer.alloc(44);
    const dataSize = pcm.length;
    header.write('RIFF', 0);
    header.writeUInt32LE(36 + dataSize, 4);
    header.write('WAVE', 8);
    header.write('fmt ', 12);
    header.writeUInt32LE(16, 16); // fmt chunk size
    header.writeUInt16LE(1, 20); // PCM
    header.writeUInt16LE(channels, 22);
    header.writeUInt32LE(sampleRate, 24);
    header.writeUInt32LE((sampleRate * channels * bitsPerSample) / 8, 28); // byte rate
    header.writeUInt16LE((channels * bitsPerSample) / 8, 32); // block align
    header.writeUInt16LE(bitsPerSample, 34);
    header.write('data', 36);
    header.writeUInt32LE(dataSize, 40);
    return Buffer.concat([header, pcm]);
  }

  // ─── Helpers ───────────────────────────────────────────────────────────

  private assertConfigured(): void {
    if (!this.apiKey) {
      throw new BadRequestException('Audio is not configured on the server yet. Please try again later.');
    }
  }

  /** ~850 chars/min spoken English. */
  private estimateSeconds(text: string): number {
    return Math.max(1, Math.round((text.length / 850) * 60));
  }

  private async logUsage(params: {
    feature: string;
    inputTokens: number;
    outputTokens: number;
    latencyMs: number;
    userId?: string | null;
  }): Promise<void> {
    try {
      const total = params.inputTokens + params.outputTokens;
      const costKes = estimateCostKes({
        provider: 'gemini',
        model: this.ttsModel,
        inputTokens: params.inputTokens,
        outputTokens: params.outputTokens,
      });
      await this.supabase.getClient().from('ai_usage_logs').insert({
        user_id: params.userId ?? null,
        user_email: null,
        feature: params.feature,
        model: this.ttsModel,
        provider: 'gemini',
        input_tokens: params.inputTokens,
        output_tokens: params.outputTokens,
        total_tokens: total,
        latency_ms: params.latencyMs,
        success: true,
        fallback_used: false,
        estimated_cost_kes: costKes,
      });
    } catch (err) {
      this.logger.debug(`audio logUsage failed (non-critical): ${err}`);
    }
  }
}
