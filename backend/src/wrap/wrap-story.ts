import { createHash } from 'crypto';

export const WRAP_START = '2025-12-31T21:00:00.000Z';
export const WRAP_END = '2026-12-31T21:00:00.000Z';
export const WRAP_VERSION = 2;
export const WRAP_SOURCES = ['visits', 'messages', 'notes', 'podcasts', 'appTime'] as const;
export type WrapSource = typeof WRAP_SOURCES[number];
export interface WrapEvidence { count: number; firstAt: string | null }
export type WrapScene = 'burst' | 'orbit' | 'stack' | 'cassette' | 'clock' | 'crown';
export interface WrapCard {
  id: string; eyebrow: string; headline: string; body: string; value?: string;
  accent: 'teal' | 'amber' | 'lilac'; scene?: WrapScene; sticker?: string; glyph?: string; caption?: string;
}
export interface WrapFact { id: WrapSource; value: number; label: string; displayValue?: string }
export interface WrapSnapshot {
  year: 2026; version: 2; id: string; generatedAt: string;
  period: { start: string; end: string; timeZone: 'Africa/Nairobi'; preview: boolean };
  variant: 'full' | 'mini' | 'welcome'; persona: { title: string; description: string } | null;
  facts: WrapFact[]; cards: WrapCard[]; unavailableSources: WrapSource[];
}

export function reportingEnd(now: Date): string {
  return new Date(Math.min(now.getTime(), Date.parse(WRAP_END))).toISOString();
}
export function formatAppTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  if (!minutes) return '<1m';
  const hours = Math.floor(minutes / 60);
  return hours ? hours + 'h' + (minutes % 60 ? ' ' + (minutes % 60) + 'm' : '') : minutes + 'm';
}
export function validateEvidence(value: unknown): WrapEvidence {
  const data = value as WrapEvidence;
  if (!data || !Number.isSafeInteger(data.count) || data.count < 0 ||
    (data.firstAt !== null && (typeof data.firstAt !== 'string' || !Number.isFinite(Date.parse(data.firstAt))))) throw new Error('Invalid aggregate');
  return { count: data.count, firstAt: data.firstAt };
}
export function buildWrap(evidence: Partial<Record<WrapSource, WrapEvidence>>, now = new Date()): WrapSnapshot {
  const end = reportingEnd(now);
  const preview = Date.parse(end) < Date.parse(WRAP_END);
  const unavailableSources = WRAP_SOURCES.filter((source) => !evidence[source]);
  const count = (source: WrapSource) => evidence[source]?.count ?? 0;
  const labels: Record<WrapSource, string> = { visits: 'recorded visit days', messages: 'saved tutor messages', notes: 'notes saved in your collection', podcasts: 'ready episodes in your library', appTime: 'recorded app time' };
  const facts: WrapFact[] = WRAP_SOURCES.filter((source) => count(source) > 0).map((id) => ({ id, value: count(id), label: labels[id], ...(id === 'appTime' ? { displayValue: formatAppTime(count(id)) } : {}) }));
  const actions = count('messages') + count('notes') + count('podcasts');
  const variant = !facts.length ? 'welcome' : count('visits') >= 3 && actions >= 5 && facts.length >= 2 ? 'full' : 'mini';
  let persona: WrapSnapshot['persona'] = null;
  const modes = [
    { source: 'notes' as const, title: 'The Note Architect', description: 'Messy ideas? You gave them a floor plan.' },
    { source: 'podcasts' as const, title: 'The Audio Explorer', description: 'Your notes got their own voice. Main-character energy.' },
    { source: 'messages' as const, title: 'The Conversation Starter', description: 'Curiosity entered the chat. You kept it there.' },
  ].sort((a, b) => count(b.source) - count(a.source));
  if (modes.every((mode) => evidence[mode.source]) && count(modes[0].source) >= 3) persona = { title: modes[0].title, description: modes[0].description };
  const cards: WrapCard[] = [{ id: 'opening', eyebrow: preview ? '2026: THE STORY SO FAR' : '2026: THE REVEAL',
    headline: variant === 'welcome' ? 'Your plot twist starts here.' : 'Plot twist: you showed up.',
    body: variant === 'welcome' ? 'No recorded chapter yet. Big stories start with one small page.' : 'Not a report card. Not a leaderboard. Just you, your curiosity, and a year worth celebrating.',
    accent: 'teal', scene: 'burst', sticker: 'YOU DID THAT', glyph: '✦', caption: 'THIS ONE’S ABOUT YOU' }];
  const copy: Record<WrapSource, Omit<WrapCard, 'id' | 'value'>> = {
    visits: { eyebrow: 'THE COMEBACK COLLECTION', headline: 'Look who kept coming back.', body: 'Little visits. Big showing-up energy. These are your recorded days with Semestra.', accent: 'amber', scene: 'orbit', sticker: 'ENCORE, PLEASE', glyph: '↻', caption: 'DAYS YOU CAME BACK' },
    messages: { eyebrow: 'CURIOSITY ENTERED THE CHAT', headline: 'Your brain had follow-up questions.', body: 'Saved messages to your tutor. The conversation was very much alive.', accent: 'lilac', scene: 'burst', sticker: 'TYPING…', glyph: '?', caption: 'SAVED TUTOR MESSAGES' },
    notes: { eyebrow: 'YOUR IDEAS HAVE RECEIPTS', headline: 'Your brain called. It wants more storage.', body: 'Notes saved in your collection this year. Organized chaos? We respect the craft.', accent: 'amber', scene: 'stack', sticker: 'KEEP THIS ENERGY', glyph: '✎', caption: 'NOTES IN YOUR COLLECTION' },
    podcasts: { eyebrow: 'NOTES, BUT MAKE IT A SHOW', headline: 'You gave your notes a main-character voice.', body: 'Ready episodes in your library. Your material got a mic. This is creation—not a listening count.', accent: 'teal', scene: 'cassette', sticker: 'ON AIR', glyph: '♫', caption: 'EPISODES YOU CREATED' },
    appTime: { eyebrow: 'TIME WELL SHOWED UP', headline: 'You made time. That’s the flex.', body: 'Recorded time in Semestra. Not every minute is verified studying—but making room for learning deserves a moment.', accent: 'lilac', scene: 'clock', sticker: 'TIME = YOURS', glyph: '◷', caption: 'RECORDED APP TIME' },
  };
  // Time gets its own early reveal, rather than being buried in a totals table.
  const ordered = [...facts].sort((a, b) => (a.id === 'appTime' ? -1 : b.id === 'appTime' ? 1 : 0));
  ordered.forEach((fact) => cards.push({ id: fact.id, ...copy[fact.id], value: fact.displayValue ?? fact.value.toLocaleString('en-US') }));
  if (persona) cards.push({ id: 'signature', eyebrow: 'AND YOUR STUDY ALTER EGO IS…', headline: persona.title, body: persona.description, accent: 'lilac', scene: 'crown', sticker: 'CERTIFIED YOU', glyph: '✧', caption: 'A SIGNATURE, NOT A BOX' });
  cards.push({ id: 'next', eyebrow: 'ROLL THE CREDITS? NOT YET.', headline: 'Same brain. New season.', body: 'Keep the curiosity. Lose the pressure. Your next little win is waiting.', accent: 'teal', scene: 'burst', sticker: 'TO BE CONTINUED', glyph: '↗', caption: 'TAKE THIS ENERGY WITH YOU' });
  const id = createHash('sha256').update(JSON.stringify({ evidence, end, version: WRAP_VERSION })).digest('hex').slice(0, 20);
  return { year: 2026, version: 2, id, generatedAt: now.toISOString(), period: { start: WRAP_START, end, timeZone: 'Africa/Nairobi', preview }, variant, persona, facts, cards, unavailableSources };
}
