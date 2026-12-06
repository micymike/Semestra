import { createHash } from 'crypto';

export const WRAP_START = '2025-12-31T21:00:00.000Z';
export const WRAP_END = '2026-12-31T21:00:00.000Z';
export const WRAP_SOURCES = ['visits', 'messages', 'notes', 'podcasts'] as const;
export type WrapSource = typeof WRAP_SOURCES[number];
export interface WrapEvidence { count: number; firstAt: string | null }
export interface WrapCard { id: string; eyebrow: string; headline: string; body: string; value?: string; accent: 'teal' | 'amber' | 'lilac' }
export interface WrapFact { id: WrapSource; value: number; label: string }
export interface WrapSnapshot {
  year: 2026; version: 1; id: string; generatedAt: string;
  period: { start: string; end: string; timeZone: 'Africa/Nairobi'; preview: boolean };
  variant: 'full' | 'mini' | 'welcome'; persona: { title: string; description: string } | null;
  facts: WrapFact[]; cards: WrapCard[]; unavailableSources: WrapSource[];
}

export function reportingEnd(now: Date): string {
  return new Date(Math.min(now.getTime(), Date.parse(WRAP_END))).toISOString();
}

export function validateEvidence(value: unknown): WrapEvidence {
  const data = value as WrapEvidence;
  if (!data || !Number.isSafeInteger(data.count) || data.count < 0 ||
    (data.firstAt !== null && (typeof data.firstAt !== 'string' || !Number.isFinite(Date.parse(data.firstAt))))) {
    throw new Error('Invalid aggregate');
  }
  return { count: data.count, firstAt: data.firstAt };
}

export function buildWrap(evidence: Partial<Record<WrapSource, WrapEvidence>>, now = new Date()): WrapSnapshot {
  const end = reportingEnd(now);
  const preview = Date.parse(end) < Date.parse(WRAP_END);
  const unavailableSources = WRAP_SOURCES.filter((source) => !evidence[source]);
  const count = (source: WrapSource) => evidence[source]?.count ?? 0;
  const actions = count('messages') + count('notes') + count('podcasts');
  const labels: Record<WrapSource, string> = {
    visits: 'recorded visit days', messages: 'saved tutor messages', notes: 'notes saved in your collection', podcasts: 'ready episodes in your library',
  };
  const facts = WRAP_SOURCES.filter((source) => count(source) > 0).map((id) => ({ id, value: count(id), label: labels[id] }));
  const variant = !facts.length ? 'welcome' : count('visits') >= 3 && actions >= 5 && facts.length >= 2 ? 'full' : 'mini';
  let persona: WrapSnapshot['persona'] = null;
  // Compare distinct modes only when repeated evidence exists; fixed tie order.
  const modes = [
    { source: 'notes' as const, title: 'The Note Architect', description: 'You gave your ideas somewhere to grow.' },
    { source: 'podcasts' as const, title: 'The Audio Explorer', description: 'You gave your notes a voice.' },
    { source: 'messages' as const, title: 'The Conversation Starter', description: 'You kept the conversation going with your tutor.' },
  ].sort((a, b) => count(b.source) - count(a.source));
  // Do not infer a dominant modality if one of the comparable sources failed.
  if (modes.every((mode) => evidence[mode.source]) && count(modes[0].source) >= 3) {
    persona = { title: modes[0].title, description: modes[0].description };
  }
  const cards: WrapCard[] = [{
    id: 'opening', eyebrow: preview ? 'YOUR YEAR SO FAR' : 'YOUR RECORDED YEAR',
    headline: variant === 'welcome' ? 'Your next chapter starts here.' : 'Your year of showing up.',
    body: variant === 'welcome' ? 'No recorded 2026 activity yet. There is still a story to build.' : 'The small moments that made your year yours. Let’s turn the pages.', accent: 'teal',
  }];
  const copy: Record<WrapSource, [string, string, string]> = {
    visits: ['YOUR RHYTHM', 'You kept coming back.', 'Days with a recorded app visit. Small returns are worth celebrating.'],
    messages: ['THE CONVERSATION', 'You kept exploring.', 'Your saved messages to the tutor this year. Each one was a chance to explore an idea.'],
    notes: ['THE PAGES YOU KEPT', 'You made room for ideas.', 'Notes saved this year that are still in your collection. A little more organized. A little more yours.'],
    podcasts: ['NOTES, WITH A VOICE', 'You gave your notes a voice.', 'Ready episodes created this year and still in your library. A new way to revisit your material—not a listening total.'],
  };
  facts.forEach((fact, i) => cards.push({ id: fact.id, eyebrow: copy[fact.id][0], headline: copy[fact.id][1], body: copy[fact.id][2], value: fact.value.toLocaleString('en-US'), accent: (['amber', 'lilac', 'teal'] as const)[i % 3] }));
  if (persona) cards.push({ id: 'signature', eyebrow: 'YOUR STUDY SIGNATURE', headline: persona.title, body: persona.description + ' A playful reflection of your recorded activity—not a fixed learning style.', accent: 'lilac' });
  cards.push({ id: 'next', eyebrow: 'THE NEXT CHAPTER', headline: 'Momentum. Not pressure.', body: 'One question. One note. One small session. Your next chapter is yours to choose.', accent: 'teal' });
  const id = createHash('sha256').update(JSON.stringify({ evidence, end, version: 1 })).digest('hex').slice(0, 20);
  return { year: 2026, version: 1, id, generatedAt: now.toISOString(), period: { start: WRAP_START, end, timeZone: 'Africa/Nairobi', preview }, variant, persona, facts, cards, unavailableSources };
}
