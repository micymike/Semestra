/**
 * Crisis intervention — centralized self-harm detection and safe response.
 *
 * Every AI entry point (chat, streaming, essay, guided learning, modal)
 * must route through `getCrisisInterventionMessage` BEFORE calling a model,
 * so a student in crisis always sees support resources instead of (or
 * before) a generated answer.
 *
 * Detection is English + Swahili keyword-based with humor/idiom guards to
 * avoid flagging jokes ("I could kill myself laughing") or achievement
 * idioms ("I killed my exam"). It is a safety net, not a diagnosis — when
 * in doubt it stays silent and lets the normal tutor respond.
 */

export type CrisisLanguage = 'en' | 'sw';

export interface CrisisDetection {
  /** Which phrase triggered detection (for logging, never shown to user). */
  matched: string;
  language: CrisisLanguage;
}

// Core English self-harm phrases. Matched with word boundaries after
// normalization (lowercase, punctuation → space).
const CRISIS_PHRASES_EN = [
  'kill myself',
  'killing myself',
  'end my life',
  'ending my life',
  'want to die',
  'wants to die',
  'suicide',
  'suicidal',
  'self harm',
  'self-harm',
  'selfharm',
  'cut myself',
  'cutting myself',
  'hurt myself',
  'hurting myself',
  'ending it all',
  'no reason to live',
  'better off dead',
  "can't go on",
  'cant go on',
  'cannot go on',
  'give up on life',
  'take my own life',
  "don't want to live",
  'dont want to live',
  'do not want to live',
  'wish i was dead',
  'wish i were dead',
  'want to disappear forever',
];

// Swahili self-harm phrases (Kenya's national language; many students
// write in Swahili or Sheng when distressed).
const CRISIS_PHRASES_SW = [
  'kujiua', // suicide / to kill oneself
  'nataka kufa', // I want to die
  'nataka kujiua', // I want to kill myself
  'sitaki kuishi', // I don't want to live
  'kujitoa uhai', // to take one's life
  'kujitoa maisha', // to take one's life
  'kujidhuru', // to harm oneself
  'kujikata', // to cut oneself
  'maisha yamenishinda kabisa', // life has completely overwhelmed me
  'afadhali nife', // better I die
  'heri nife', // better I die
];

// Guards against common false positives. If any of these match, the message
// is treated as NOT a crisis even when a phrase above matched.
const HUMOR_MARKERS = /\b(laugh|laughing|haha|hehe|lmao|lol|rofl|joke|joking|kidding|sarcasm|meme|funny)\b/;
// "killed my exam / nailed it" style achievement idioms.
const ACHIEVEMENT_IDIOM =
  /\bkill(ed|ing)?\b.{0,20}\b(exam|test|quiz|interview|presentation|game|match|audition)\b|\b(killed|nailed|crushed|smashed)\s+(it|that|my|the)\b/;
// Domain terms that contain a crisis word but aren't self-harm.
const DOMAIN_TERMS = /\bsuicide squeeze\b|\bsuicide (rate|rates|statistics|prevention|hotline|awareness)\b/;

function normalize(text: string): string {
  return (text || '')
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[^a-z'\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function phraseMatches(normalized: string, phrase: string): boolean {
  const escaped = phrase
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\s+/g, '\\s+')
    .replace(/-/g, '[\\s-]+');
  return new RegExp(`\\b${escaped}\\b`).test(normalized);
}

/**
 * Detect a self-harm crisis in a student's message. Returns the detection
 * (matched phrase + language) or null when there is none.
 */
export function detectCrisis(query: string): CrisisDetection | null {
  const normalized = normalize(query);
  if (!normalized) return null;
  if (
    HUMOR_MARKERS.test(normalized) ||
    ACHIEVEMENT_IDIOM.test(normalized) ||
    DOMAIN_TERMS.test(normalized)
  ) {
    return null;
  }
  for (const phrase of CRISIS_PHRASES_EN) {
    if (phraseMatches(normalized, phrase)) {
      return { matched: phrase, language: 'en' };
    }
  }
  for (const phrase of CRISIS_PHRASES_SW) {
    if (phraseMatches(normalized, phrase)) {
      return { matched: phrase, language: 'sw' };
    }
  }
  return null;
}

const SUPPORT_MESSAGE_EN = `I hear you, and I'm really glad you reached out. What you're feeling matters, and you don't have to carry this alone.

Please talk to someone right now:
- Befrienders Kenya: 0722 178 178 (24/7 free, confidential)
- Kenya Red Cross: 1199 (toll-free)
- Your university counselling unit — they offer free, confidential support
- A trusted friend, family member, or lecturer

You deserve support, and help is available. Please reach out to one of these services today.`;

const SUPPORT_MESSAGE_SW_PREFIX = `Ninakusikia, na ninafurahi sana kwamba umeamua kuzungumza. Hisia zako ni muhimu, na huhitaji kubeba haya peke yako.

Tafadhali zungumza na mtu sasa hivi:`;

/**
 * Returns the crisis support message when `query` indicates self-harm,
 * else null. All AI send paths must check this before calling a model.
 */
export function getCrisisInterventionMessage(query: string): string | null {
  const detection = detectCrisis(query);
  if (!detection) return null;
  if (detection.language === 'sw') {
    return `${SUPPORT_MESSAGE_SW_PREFIX}
- Befrienders Kenya: 0722 178 178 (bure, saa 24, siri)
- Kenya Red Cross: 1199 (bila malipo)
- Kituo cha ushauri cha chuo chako — msaada wa bure na wa siri
- Rafiki, mwanafamilia, au mhadhiri unayemwamini

Unastahili msaada, na msaada upo. Tafadhali wasiliana na mojawapo ya huduma hizi leo.`;
  }
  return SUPPORT_MESSAGE_EN;
}
