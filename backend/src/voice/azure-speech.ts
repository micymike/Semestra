import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Pure Azure Speech helpers shared by VoiceService (read-aloud / STT) and
 * AudioService (podcast TTS). This module deliberately imports no service,
 * so `audio.service` and `voice.service` can both depend on it without a
 * circular import (the cycle left the AudioService token undefined during
 * decorator evaluation → Nest's `?` at VoiceService index 2).
 */

export interface SpeechConfig {
  key: string;
  sttUrl: string;
  ttsUrl: string;
  voice: string;
}

function escapeSsml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Build the Azure SSML payload. No <break> padding elements are emitted —
 * that (not a prosody attribute) is what keeps lead-in/end silence trimmed:
 * the text starts and ends immediately inside the prosody container.
 * Speed is deliberately uncontrolled on this path: no rate attribute is
 * ever emitted, so the voice runs at its natural pace (a rate knob kept
 * making delivery sound rushed). Pitch and volume are the only levers.
 * Dramatic beats are injected after escaping (mirroring the dialogue
 * builder): `?` earns the long comedic pause, `.`/`!` the sentence beat,
 * `:` a setup pause before the drop, and em-dash a deadpan hitch. Only
 * punctuation followed by whitespace triggers, so decimals (`3.14`),
 * times (`12:30`), and the final sentence never get one.
 * Word stress follows: shouted ALL-CAPS words hit hard, and the opening
 * word lands moderate (GuyNeural is one of three voices that honor word
 * emphasis — verified against the Azure SSML docs).
 * Non-roast callers with default prosody get plain SSML with no <prosody>
 * wrapper, byte-identical to the pre-roast delivery.
 * An optional expressive `style` (roast only) wraps the text in
 * <mstts:express-as> at the given degree (clamped to Azure's 0.01–2);
 * anything but a lowercase style token is ignored so a bad value can never
 * break the document.
 */
/**
 * Pause map in milliseconds — tune by ear. `?` carries the roast's punchline
 * beat, `.`/`!` the sentence breath, `:` the setup pause, em-dash the hitch.
 */
const BREAK_QUESTION_MS = 900;
const BREAK_SENTENCE_MS = 450;
const BREAK_COLON_MS = 400;
const BREAK_DASH_MS = 350;

export function buildAzureSpeakSsml(
  voice: string,
  text: string,
  prosody: { pitch: number; volume: number },
  style?: string,
  styleDegree = '1',
): string {
  const escaped = escapeSsml(text.trim());
  const express = style && /^[a-z][a-z-]*$/.test(style) ? style : undefined;
  const degree = /^\d+(\.\d+)?$/.test(styleDegree)
    ? String(Math.min(2, Math.max(0.01, parseFloat(styleDegree))))
    : '1';
  const isDefault = prosody.pitch === 0 && prosody.volume === 100;
  if (isDefault && !express) {
    return `<speak version='1.0' xml:lang='en-US'><voice name='${voice}'>${escaped}</voice></speak>`;
  }
  const pct = (n: number) => `${Math.round(n)}%`;
  const signedPct = (n: number) => `${n < 0 ? '-' : ''}${Math.round(Math.abs(n))}%`;
  // Emphasis BEFORE beats: caps first, so a caps opener is already wrapped
  // and the moderate pass (guarded by startsWith) never nests inside it.
  let rich = escaped.replace(/\b([A-Z]{2,})\b/g, `<emphasis level='strong'>$1</emphasis>`);
  if (!rich.startsWith('<')) {
    rich = rich.replace(/^(\S+)/, `<emphasis level='moderate'>$1</emphasis>`);
  }
  // Beats AFTER markup: entities (`&gt;`) and decimals (`3.14`) pass intact.
  const withBreaks = rich
    .replace(/\?(\s)/g, `?<break time='${BREAK_QUESTION_MS}ms'/>$1`)
    .replace(/([.!])(\s)/g, `$1<break time='${BREAK_SENTENCE_MS}ms'/>$2`)
    .replace(/:(\s)/g, `:<break time='${BREAK_COLON_MS}ms'/>$1`)
    .replace(/—(\s)/g, `—<break time='${BREAK_DASH_MS}ms'/>$1`);
  const body = express
    ? `<mstts:express-as style='${express}' styledegree='${degree}'>${withBreaks}</mstts:express-as>`
    : withBreaks;
  const mstts = express ? ` xmlns:mstts='http://www.w3.org/2001/mstts'` : '';
  return (
    `<speak version='1.0'${mstts} xml:lang='en-US'><voice name='${voice}'>` +
    `<prosody pitch='${signedPct(prosody.pitch)}' volume='${pct(prosody.volume)}'>` +
    `${body}</prosody></voice></speak>`
  );
}

/**
 * Roast delivery character: an annoyed older brother, not the calm tutor
 * voice. GuyNeural carries the 'unfriendly' expressive style for everyday
 * wrongs and 'angry' for savage-tier streaks (both listed for GuyNeural in
 * the Azure voice gallery); AZURE_ROAST_VOICE overrides the voice for
 * operators, and the speak() path retries without the style when a custom
 * voice 400s on it.
 */
export const ROAST_VOICE_STYLE = 'unfriendly';
export const SAVAGE_VOICE_STYLE = 'angry';
/** Expressive strength for roast styles (Azure range 0.01–2, default 1). */
export const ROAST_STYLE_DEGREE = '1.5';
export const DEFAULT_ROAST_VOICE = 'en-US-GuyNeural';

export function resolveRoastVoice(config: ConfigService): string {
  return (
    config.get<string>('AZURE_ROAST_VOICE') ||
    process.env.AZURE_ROAST_VOICE ||
    DEFAULT_ROAST_VOICE
  );
}

/**
 * One line of a two-speaker podcast script. Azure has no multi-speaker
 * config like Gemini's — host and tutor are separate <voice> elements in
 * one SSML document (see buildAzureDialogueSsml below).
 */
export interface DialogueTurn {
  speaker: 'host' | 'tutor';
  text: string;
}

/**
 * Parse a "Host: ..." / "Tutor: ..." script into dialogue turns. Lines
 * without a speaker prefix are attributed to the host (primary voice),
 * mirroring the sentence-fallback in AudioService.splitDialogueScript.
 */
export function parseDialogueTurns(script: string): DialogueTurn[] {
  const turns: DialogueTurn[] = [];
  for (const rawLine of (script || '').split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = line.match(/^(host|tutor)\s*:\s*(.*)$/i);
    if (match) {
      const text = match[2].trim();
      if (text) {
        turns.push({
          speaker: match[1].toLowerCase() === 'tutor' ? 'tutor' : 'host',
          text,
        });
      }
      continue;
    }
    turns.push({ speaker: 'host', text: line });
  }
  return turns;
}

/**
 * Podcast SSML: alternating host/tutor <voice> elements in one document,
 * so one Azure request carries the whole chunk. Lively delivery by design
 * (a boring monotone is what students complained about): each turn gets a
 * <prosody> — host brighter/faster than tutor, pitch varying per turn so
 * the episode never flatlines — a <break> inside each turn at sentence
 * punctuation, and a short inter-turn break for natural back-and-forth.
 * The inter-turn break lives INSIDE each <voice> (trailing child): Azure
 * rejects a <break> as a direct child of <speak> with an empty-body 400.
 * The roast read-aloud path (buildAzureSpeakSsml) is separate, untouched.
 * Utterance text is escaped; voice names are server-side config, never
 * user input. The `<break>` tags are injected AFTER escaping, and the
 * sentence regex only touches `. ! ?` followed by whitespace, so escaped
 * entities (`&gt;`, `&amp;`) and decimals (`3.14`) pass through intact.
 */
export function buildAzureDialogueSsml(
  hostVoice: string,
  tutorVoice: string,
  turns: DialogueTurn[],
): string {
  if (!turns.length) {
    return `<speak version='1.0' xml:lang='en-US'><voice name='${hostVoice}'></voice></speak>`;
  }
  const parts = turns
    .map((turn, i) => {
      const voice = turn.speaker === 'tutor' ? tutorVoice : hostVoice;
      const escaped = escapeSsml(turn.text.trim());
      const withBreaks = escaped.replace(/([.!?])(\s)/g, `$1<break time='180ms'/>$2`);
      const isHost = turn.speaker !== 'tutor';
      const rate = isHost ? '108%' : '102%';
      const pitch = `+${(isHost ? 5 : 2) + (i % 3)}%`;
      return `<voice name='${voice}'><prosody rate='${rate}' pitch='${pitch}'>${withBreaks}</prosody><break time='220ms'/></voice>`;
    })
    .join('');
  return `<speak version='1.0' xml:lang='en-US'>${parts}</speak>`;
}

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
    // Newer AI Services resources (OpenAI-style endpoint on a cognitiveservices
    // host) serve TTS under /tts/ — the bare /cognitiveservices/v1 route there
    // 404s "Resource not found" (verified live against the semestra resource:
    // /cognitiveservices/v1 404, /tts/cognitiveservices/v1 200). Regional
    // {region}.tts.speech.microsoft.com hosts need no prefix (branch above).
    ttsUrl = `${origin}/tts/cognitiveservices/v1`;
  } else {
    throw new BadRequestException(
      'Voice is not set up yet. Add AZURE_SPEECH_REGION or AZURE_SPEECH_ENDPOINT to the server .env.',
    );
  }
  return { key, sttUrl, ttsUrl, voice };
}
