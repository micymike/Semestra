import { BadRequestException, Injectable, Logger, ConflictException, HttpException, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { estimateCostKes, estimateTtsCostKes } from '../ai/model-pricing';
import { SupabaseService } from '../supabase/supabase.service';
import { R2Service } from '../storage/r2.service';
import { AiGatewayService } from '../ai/ai-gateway.service';
import {
  resolveSpeechConfig,
  buildAzureDialogueSsml,
  parseDialogueTurns,
  type SpeechConfig,
} from '../voice/azure-speech';

/**
 * Audio generation — Azure TTS for podcasts, Gemini for single-voice /speak.
 *
 * Podcast engine (2026): Azure long-form synthesis (en-US-JennyNeural host
 * path, the same engine Mimo's roast uses) — Gemini's per-call output cap
 * (~8k tokens) stalled episodes at ~4 minutes, while Azure returns full
 * chunks with no such wall. Gemini dialogue synthesis is kept behind
 * PODCAST_TTS_ENGINE=gemini for rollback; /speak single-voice is untouched
 * (Gemini warm tutor).
 *
 * Beta rules (user's call): one podcast at a time per user, 10 min max,
 * natural multi-speaker delivery. Single-voice /speak is uncapped except by
 * input length. Everything lands in R2 + ai_usage_logs (attributed — the
 * embedding NULL-user lesson). R2 keys are unchanged (units/audio/...).
 *
 * 10-min cap by words: clear talk-podcast speech runs ~150–160 wpm, so the
 * cap is 1,600 words at 160 wpm (10 min). Long sources are AUTO-SUMMARIZED
 * (NotebookLM-style) down to ~1400 words before scripting — never rejected
 * for length, never silently truncated. The generated script is still
 * automatically repaired to fit the cap before synthesis.
 */

/** Clear talk-podcast pace: 160 words/min (upper end of the 150–160 reality). */
export const PODCAST_WORDS_PER_MINUTE = 160;
export const PODCAST_MAX_MINUTES = 10;
export const PODCAST_MAX_WORDS = PODCAST_WORDS_PER_MINUTE * PODCAST_MAX_MINUTES;
export const PODCAST_MAX_SECONDS = PODCAST_MAX_MINUTES * 60;
/** NotebookLM-style summary target for long sources (leaves headroom under the 1600-word script budget). */
export const PODCAST_SUMMARY_TARGET_WORDS = 1400;
/** Leave room for natural dialogue and model word-count variance. */
export const PODCAST_SCRIPT_TARGET_WORDS = 1400;
/** User-facing over-cap copy (must surface verbatim to students). */
export const PODCAST_OVER_CAP_MESSAGE = 'Keep it under ~1600 words for 10 minutes.';

/** Words in `text` (whitespace-split). Empty text counts as 0. */
export function countPodcastWords(text: string): number {
  const trimmed = (text || '').trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

/** Estimated spoken seconds at PODCAST_WORDS_PER_MINUTE. Minimum 1s. */
export function estimatePodcastSeconds(text: string): number {
  const words = countPodcastWords(text);
  return Math.max(1, Math.round((words / PODCAST_WORDS_PER_MINUTE) * 60));
}

/** Student-safe over-cap message with the actual size + estimate. */
export function overCapPodcastMessage(words: number): string {
  const minutes = Math.max(1, Math.round(words / PODCAST_WORDS_PER_MINUTE));
  return `This episode would run about ${minutes} minutes (${words} words). ${PODCAST_OVER_CAP_MESSAGE}`;
}

/** Throw a student-safe 400 when `text` exceeds the 10-min word cap. */
export function assertPodcastWithinCap(text: string): void {
  const words = countPodcastWords(text);
  if (words > PODCAST_MAX_WORDS) {
    throw new BadRequestException(overCapPodcastMessage(words));
  }
}
@Injectable()
export class AudioService {
  private readonly logger = new Logger(AudioService.name);
  private readonly apiKey: string;
  private readonly ttsModel: string;
  private readonly speakVoice: string;
  private readonly hostVoice: string;
  private readonly tutorVoice: string;
  /** Podcast TTS engine: 'azure' (default, long-form) or legacy 'gemini'. */
  private readonly podcastEngine: 'azure' | 'gemini';
  private readonly azureHostVoice: string;
  private readonly azureTutorVoice: string;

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
    // Server-side development only: never trust a client flag or Origin
    // header to disable quotas on the production API.
    const environment = this.config.get<string>('NODE_ENV') ?? process.env.NODE_ENV;
    if (environment === 'development') return;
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

  /** Hard char ceiling on the generated script. The 10-min WORD cap
   *  (PODCAST_MAX_WORDS) is the real limit — this only stops a pathological
   *  script (e.g. one very long word) from ballooning SSML. */
  private static readonly MAX_PODCAST_SCRIPT_CHARS = 13000;
  /** Transport mercy cap on the raw source. Long sources are summarized
   *  first (see summarizeSourceForPodcast), so this only bounds pathological
   *  inputs after summarization. */
  private static readonly MAX_PODCAST_SOURCE_CHARS = 200000;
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

    // Podcast engine: Azure by default (Mimo's Jenny path, long-form).
    // PODCAST_TTS_ENGINE=gemini restores the legacy dialogue path. Azure
    // voices default to Jenny (host, same as Mimo roast) + Guy (tutor).
    const engineRaw = (
      this.config.get<string>('PODCAST_TTS_ENGINE') ??
      process.env.PODCAST_TTS_ENGINE ??
      'azure'
    )
      .toString()
      .toLowerCase()
      .trim();
    this.podcastEngine = engineRaw === 'gemini' ? 'gemini' : 'azure';
    this.azureHostVoice =
      this.config.get<string>('AZURE_PODCAST_HOST_VOICE') ??
      process.env.AZURE_PODCAST_HOST_VOICE ??
      this.config.get<string>('AZURE_SPEECH_VOICE') ??
      process.env.AZURE_SPEECH_VOICE ??
      'en-US-JennyNeural';
    this.azureTutorVoice =
      this.config.get<string>('AZURE_PODCAST_TUTOR_VOICE') ??
      process.env.AZURE_PODCAST_TUTOR_VOICE ??
      'en-US-GuyNeural';
    this.logger.log(
      `Podcast TTS engine "${this.podcastEngine}" (host "${this.azureHostVoice}", tutor "${this.azureTutorVoice}")`,
    );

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
  }): Promise<{ audioUrl: string; key: string; seconds: number; scriptChars: number; id: string; sourceSummary: boolean }> {
    if (!input.userId) throw new BadRequestException('userId is required (beta tracks one podcast per user)');
    // Quota first (cheap DB check), then the concurrency lock. Only `ready`
    // rows count — a failed cook writes nothing, so it costs nothing.
    await this.assertDailyQuota(input.userId);
    if (this.podcastActive.has(input.userId)) {
      throw new ConflictException(
        'Your podcast is still cooking — one at a time in beta. Try again in a couple of minutes.',
      );
    }
    this.assertPodcastConfigured();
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
      // NotebookLM-style auto-summarize (never reject for length): a source
      // over the 10-min budget is condensed to PODCAST_SUMMARY_TARGET_WORDS
      // preserving lecture order, then scripted from the summary.
      let effectiveSource = source;
      let sourceSummary = false;
      const sourceWords = countPodcastWords(source);
      if (sourceWords > PODCAST_MAX_WORDS) {
        this.logger.log(
          `Podcast source ${sourceWords} words > ${PODCAST_MAX_WORDS} — summarizing to ~${PODCAST_SUMMARY_TARGET_WORDS} words`,
        );
        effectiveSource = await this.summarizeSourceForPodcast(input.userId, source);
        sourceSummary = true;
      }
      if (effectiveSource.length > AudioService.MAX_PODCAST_SOURCE_CHARS) {
        effectiveSource = effectiveSource.slice(0, AudioService.MAX_PODCAST_SOURCE_CHARS);
        this.logger.warn(
          `Podcast source truncated to ${AudioService.MAX_PODCAST_SOURCE_CHARS} chars (transport mercy cap)`,
        );
      }

      // Script via the cheap text path (Groq first, Azure fallback — free tier).
      const script = await this.buildScript(input.userId, effectiveSource);
      // Model overages are our responsibility, not an input error. Repair
      // before paying for TTS; never slice a script mid-sentence.
      const scriptCapped = await this.fitScriptToBudget(input.userId, script);
      const seconds = this.estimateSeconds(scriptCapped);

      const audio = await this.synthesizeDialogue(scriptCapped);
      const fileName = `podcast_${Date.now()}.wav`;
      const uploaded = await this.r2.uploadFile(audio.buffer, {
        unitId: input.unitId || 'audio',
        fileName,
        contentType: audio.mimeType,
      });

      // Token counts stay estimate-shaped for volume stats; the COST for the
      // Azure engine comes from actual SSML chars (see logUsage).
      await this.logUsage({
        feature: 'podcast_beta',
        inputTokens: Math.ceil((effectiveSource.length + scriptCapped.length) / 4),
        outputTokens: seconds * 25,
        latencyMs: Date.now() - startTime,
        userId: input.userId,
        provider: this.podcastEngine === 'azure' ? 'azure' : 'gemini',
        model:
          this.podcastEngine === 'azure'
            ? `${this.azureHostVoice}+${this.azureTutorVoice}`
            : this.ttsModel,
        ...(this.podcastEngine === 'azure' && typeof audio.ssmlChars === 'number'
          ? { azureSsmlChars: audio.ssmlChars }
          : {}),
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

      return { audioUrl: uploaded.publicUrl, key: uploaded.key, seconds, scriptChars: scriptCapped.length, id: savedId, sourceSummary };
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

  // ─── NotebookLM-style auto-summarize ────────────────────────────────────

  /**
   * Condense an over-budget source to PODCAST_SUMMARY_TARGET_WORDS (~1400)
   * preserving lecture flow and order — the podcast is then scripted from
   * this summary. Called only when the source exceeds PODCAST_MAX_WORDS;
   * short sources skip it entirely (sourceSummary stays false).
   */
  async summarizeSourceForPodcast(userId: string, text: string): Promise<string> {
    const source = (text || '').trim();
    if (!source) throw new BadRequestException('Provide text or a processed fileId');
    const prompt =
      `Condense these study notes to ~${PODCAST_SUMMARY_TARGET_WORDS} words for a 10-minute podcast (NotebookLM-style). ` +
      'Preserve lecture flow and order: keep the same structure and headings in sequence, ' +
      'all key terms, precise definitions, formulas, steps, and one concrete example per idea. ' +
      'Drop filler, repetition, introductions, and meta-commentary. ' +
      'Write in clear, podcast-friendly prose that a Host + Tutor can voice naturally — ' +
      'no greetings, no "in this episode", no stage directions, no invented facts. ' +
      'If the source is longer, compress relentlessly to fit the target; every section must stay represented in order.\n\n' +
      `NOTES:\n${source}`;
    const res: any = await this.aiGateway.complete({
      userId,
      messages: [{ role: 'user', content: prompt }],
      action: 'podcast_summarize',
      feature: 'podcast_summarize',
      options: { temperature: 0.3, maxTokens: 2400 },
    });
    const summary: string =
      res?.choices?.[0]?.message?.content?.trim() ||
      res?.response?.trim() ||
      '';
    if (!summary) throw new BadRequestException('Could not summarize your source — try again in a moment.');
    // Safety net: the target leaves headroom, but a verbose model could still
    // overshoot the hard cap — trim on a word boundary so scripting never
    // has to reject a summarized source.
    const words = countPodcastWords(summary);
    if (words > PODCAST_MAX_WORDS) {
      this.logger.warn(
        `Podcast summary ${words} words still over cap ${PODCAST_MAX_WORDS} — trimming to fit`,
      );
      return summary.split(/\s+/).slice(0, PODCAST_MAX_WORDS).join(' ');
    }
    return summary;
  }

  // ─── Script ────────────────────────────────────────────────────────────

  private async buildScript(userId: string, source: string): Promise<string> {
    // Oct 10 brief was too dry ("at most one joke") — Oct/Nov feedback: a
    // podcast is meant to be fun. NotebookLM-style banter now: Host reacts,
    // interrupts and asks follow-ups, Tutor explains with everyday analogies,
    // dry humor targets the MATERIAL, never the listener (roast-safe).
    const prompt =
      'Turn these study notes into a FUN NotebookLM-style 2-host podcast script (Host + Tutor) — ' +
      'a podcast should feel like two friends talking on a good day, never a dry robotic summary. ' +
      'Host = curious co-learner + hype-man: reacts out loud ("Wait, so...?", "Okay, that\'s wild", "Hold on, actually..."), ' +
      'asks follow-up questions, plays devil\'s advocate, and says what just clicked. ' +
      'Tutor = the explainer who banter back: corrects gently, gives one concrete everyday analogy per idea ' +
      '(matatu, chama, exam-season life, campus stuff) plus an example that lands. ' +
      'Banter rules: every idea gets a mini exchange — reaction, explanation, follow-up — ' +
      'short back-and-forth call-and-response lines, never a long lecture monologue. ' +
      'Use natural talk fillers ("you know what I mean?", "right?", "actually"), occasional dry humor ' +
      'that reacts to the MATERIAL, and warm commentary energy throughout. ' +
      'Never read bullet points or the notes verbatim, never use markdown, headings, lists, or stage directions ("[laughs]"). ' +
      'Safety: jokes punch at the idea/situation, never at the listener — no personal attacks, ' +
      'no teasing anyone for not knowing, keep it kind. One light aside per segment max; teaching stays the point. ' +
      'Rules: lines ONLY as "Host: ..." or "Tutor: ..." (nothing else), ' +
      'end with a 3-point recap (no jokes in the recap). ' +
      `Aim for ${PODCAST_SCRIPT_TARGET_WORDS} words or fewer, including speaker labels; ` +
      'this must fit ~10 minutes spoken (strictly under 1600 words).\n\n' +
      `NOTES:\n${source}`;
    const res: any = await this.aiGateway.complete({
      userId,
      messages: [{ role: 'user', content: prompt }],
      action: 'podcast_script',
      feature: 'podcast_script',
      options: { temperature: 0.85, maxTokens: 2400 },
    });
    const script: string =
      res?.choices?.[0]?.message?.content?.trim() ||
      res?.response?.trim() ||
      '';
    if (!script) throw new BadRequestException('Could not draft the podcast script — try again in a moment.');
    return script;
  }

  private scriptFitsBudget(script: string): boolean {
    return !!script.trim() && countPodcastWords(script) <= PODCAST_MAX_WORDS &&
      script.length <= AudioService.MAX_PODCAST_SCRIPT_CHARS;
  }

  /** Two bounded editorial attempts, then a local, complete-sentence fallback. */
  private async fitScriptToBudget(userId: string, script: string): Promise<string> {
    if (this.scriptFitsBudget(script)) return script;
    let candidate = script;
    for (let attempt = 1; attempt <= 2; attempt++) {
      this.logger.warn(`Podcast script repair ${attempt}: ${countPodcastWords(candidate)} words, ${candidate.length} chars`);
      try {
        const res: any = await this.aiGateway.complete({
          userId,
          action: 'podcast_script',
          feature: 'podcast_script_repair',
          messages: [{ role: 'user', content:
            `Edit this podcast to at most ${PODCAST_SCRIPT_TARGET_WORDS} words including speaker labels ` +
            `and at most 11500 characters. It currently has ${countPodcastWords(candidate)} words. ` +
            'Remove repetitive banter and filler first. Preserve every key teaching point, definitions, ' +
            'formulas, examples, original order, both speakers, and the closing recap. ' +
            'Do not invent facts or cut sentences. Output ONLY Host: / Tutor: lines.\n\n' + candidate,
          }],
          options: { temperature: 0.2, maxTokens: 2400 },
        });
        const repaired = res?.choices?.[0]?.message?.content?.trim() || res?.response?.trim() || '';
        const validDialogue = repaired && /^Host:\s*\S/im.test(repaired) &&
          /^Tutor:\s*\S/im.test(repaired) && repaired.split('\n')
            .filter((line: string) => line.trim()).every((line: string) => /^(Host|Tutor):\s*\S/i.test(line.trim()));
        if (validDialogue) {
          if (this.scriptFitsBudget(repaired)) return repaired;
          if (repaired.length < candidate.length) candidate = repaired;
        }
      } catch (error) {
        this.logger.warn(`Podcast script repair ${attempt} failed: ${error instanceof Error ? error.message : 'unknown error'}`);
      }
    }
    this.logger.warn('Podcast script using local sentence-budget fallback');
    return this.compactScriptLocally(candidate);
  }

  /** Retain original wording/order, prioritize the ending and coverage of
   * each turn, then fill remaining space. No made-up content or broken words. */
  private compactScriptLocally(script: string): string {
    const turns = parseDialogueTurns(script);
    const sentences = turns.map((turn) => turn.text.split(/(?<=[.!?])\s+/).filter(Boolean));
    const kept = turns.map(() => new Set<number>());
    const render = () => turns.map((turn, i) => {
      const text = sentences[i].filter((_, j) => kept[i].has(j)).join(' ');
      return text ? `${turn.speaker === 'tutor' ? 'Tutor' : 'Host'}: ${text}` : '';
    }).filter(Boolean).join('\n');
    const add = (i: number, j: number) => {
      kept[i].add(j);
      if (!this.scriptFitsBudget(render())) kept[i].delete(j);
    };
    // Reserve the closing recap before choosing content across the episode.
    const last = turns.length - 1;
    if (last >= 0) sentences[last].forEach((_, j) => add(last, j));
    const maxSentences = Math.max(0, ...sentences.map((items) => items.length));
    for (let j = 0; j < maxSentences; j++) {
      for (let i = 0; i < last; i++) {
        if (j < sentences[i].length) add(i, j);
      }
    }
    const compacted = render();
    const originalSpeakers = new Set(turns.map((turn) => turn.speaker));
    const retainedSpeakers = new Set(parseDialogueTurns(compacted).map((turn) => turn.speaker));
    if (!this.scriptFitsBudget(compacted) || retainedSpeakers.size < originalSpeakers.size) {
      throw new BadRequestException('We couldn’t finish your episode. Please try again.');
    }
    return compacted;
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
   * Podcast dialogue synthesis — engine dispatch. Azure by default
   * (synthesizeDialogueAzure); PODCAST_TTS_ENGINE=gemini keeps the legacy
   * Gemini chunked path for rollback.
   */
  private async synthesizeDialogue(
    script: string,
  ): Promise<{ buffer: Buffer; mimeType: string; latencyMs: number; ssmlChars?: number }> {
    if (this.podcastEngine === 'gemini') {
      return this.synthesizeDialogueGemini(script);
    }
    return this.synthesizeDialogueAzure(script);
  }

  /**
   * Multi-speaker synthesis, CHUNKED.
   *
   * Gemini TTS caps output at ~8,192 tokens ≈ 6 minutes per request — a
   * single-call 15-min podcast got truncated. We now split the script at
   * Host:/Tutor: line boundaries, synthesize sequentially (order = play
   * order), stitch the raw PCM pieces with a short silence gap, and wrap
   * ONE WAV at the end. Duration is bounded only by MAX_PODCAST_SCRIPT_CHARS.
   * Legacy path — podcast default is now Azure (see below).
   */
  private async synthesizeDialogueGemini(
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

  /**
   * Azure long-form dialogue synthesis (podcast default). Same chunking /
   * PCM-stitch contract as the Gemini path — one WAV, R2 key unchanged —
   * but each chunk is synthesized with Azure Speech SSML through the
   * voice.service builders (host = en-US-JennyNeural, tutor =
   * en-US-GuyNeural). Azure has no ~8k-token per-call wall, so a 10-min
   * episode fits without truncation. RIFF 24kHz output matches the 24kHz
   * pcmToWav stitch, so chunks join with the same 350ms gap.
   */
  async synthesizeDialogueAzure(
    script: string,
  ): Promise<{ buffer: Buffer; mimeType: string; latencyMs: number; ssmlChars: number }> {
    const startTime = Date.now();
    const chunks = AudioService.splitDialogueScript(script);
    if (chunks.length === 0) throw new BadRequestException('Podcast script is empty.');

    if (chunks.length > 1) {
      this.logger.log(
        `Podcast script split into ${chunks.length} Azure chunks (~${AudioService.DIALOGUE_CHUNK_CHARS} chars each)`,
      );
    }

    const speech = resolveSpeechConfig(this.config);
    const pcmPieces: Buffer[] = [];
    let ssmlChars = 0;
    for (let i = 0; i < chunks.length; i++) {
      const turns = parseDialogueTurns(chunks[i]);
      if (!turns.length) continue;
      if (pcmPieces.length > 0) pcmPieces.push(Buffer.alloc(AudioService.CHUNK_GAP_BYTES));
      const ssml = buildAzureDialogueSsml(this.azureHostVoice, this.azureTutorVoice, turns);
      ssmlChars += ssml.length;
      pcmPieces.push(await this.synthesizeAzureChunk(speech, ssml, i + 1, chunks.length));
    }
    if (!pcmPieces.length) throw new BadRequestException('Podcast script is empty.');

    const merged = pcmPieces.length === 1 ? pcmPieces[0] : Buffer.concat(pcmPieces);
    return {
      buffer: this.pcmToWav(merged, 24000, 1, 16),
      mimeType: 'audio/wav',
      latencyMs: Date.now() - startTime,
      ssmlChars,
    };
  }

  /** One Azure SSML request → raw PCM (RIFF header stripped for stitching). */
  private async synthesizeAzureChunk(
    speech: SpeechConfig,
    ssml: string,
    index: number,
    total: number,
  ): Promise<Buffer> {
    let res: Response;
    try {
      res = await fetch(speech.ttsUrl, {
        method: 'POST',
        headers: {
          'Ocp-Apim-Subscription-Key': speech.key,
          'Content-Type': 'application/ssml+xml',
          'X-Microsoft-OutputFormat': 'riff-24khz-16bit-mono-pcm',
        },
        body: ssml,
        signal: AbortSignal.timeout(300000),
      });
    } catch (e: any) {
      this.logger.error(`Azure podcast TTS request failed (chunk ${index}/${total}): ${e?.message || e}`);
      throw new BadRequestException(
        `Podcast TTS failed on chunk ${index}/${total} — try again in a moment.`,
      );
    }
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new BadRequestException(
        `Podcast TTS failed on chunk ${index}/${total} (${res.status}): ${body.slice(0, 200)}`,
      );
    }
    const bytes = Buffer.from(await res.arrayBuffer());
    return this.extractAzurePcm(bytes, `chunk ${index}/${total}`);
  }

  /**
   * Strip Azure RIFF output to raw PCM. Requested `riff-24khz-16bit-mono-pcm`
   * returns a standard 44-byte-header WAV (same layout as Gemini's) so it
   * stitches with the shared gap + pcmToWav. Raw PCM without a header is
   * accepted as-is (identical 24kHz mono layout).
   */
  private extractAzurePcm(raw: Buffer, where: string): Buffer {
    if (!raw.length) {
      throw new BadRequestException(`TTS returned no audio (${where}) — try again in a moment.`);
    }
    if (
      raw.length > 44 &&
      raw.slice(0, 4).toString('ascii') === 'RIFF' &&
      raw.slice(8, 12).toString('ascii') === 'WAVE'
    ) {
      return raw.slice(44);
    }
    this.logger.warn(`Azure TTS returned raw PCM without RIFF header (${where}) — stitching as 24kHz`);
    return raw;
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

  /** Podcast readiness: Azure speech config (default) or Gemini key. */
  private assertPodcastConfigured(): void {
    if (this.podcastEngine === 'azure') {
      // Throws a setup error when Azure speech credentials are missing.
      resolveSpeechConfig(this.config);
      return;
    }
    this.assertConfigured();
  }

  /** ~160 words/min spoken English (talk-podcast pace). */
  private estimateSeconds(text: string): number {
    return estimatePodcastSeconds(text);
  }

  private async logUsage(params: {
    feature: string;
    inputTokens: number;
    outputTokens: number;
    latencyMs: number;
    userId?: string | null;
    provider?: string;
    model?: string;
    /** Raw SSML chars sent to Azure (tags included — Azure bills those too).
     *  Present only for the Azure engine; Gemini bills tokens instead. */
    azureSsmlChars?: number;
  }): Promise<void> {
    try {
      const total = params.inputTokens + params.outputTokens;
      const provider = params.provider ?? 'gemini';
      const model = params.model ?? this.ttsModel;
      // Azure Neural TTS bills PER CHARACTER ($15/1M), not per token —
      // token math undercounts a 10-min episode ~100x. Gemini bills tokens.
      const costKes =
        params.azureSsmlChars != null
          ? estimateTtsCostKes({ chars: params.azureSsmlChars })
          : estimateCostKes({
              provider,
              model,
              inputTokens: params.inputTokens,
              outputTokens: params.outputTokens,
            });
      await this.supabase.getClient().from('ai_usage_logs').insert({
        user_id: params.userId ?? null,
        user_email: null,
        feature: params.feature,
        model,
        provider,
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
