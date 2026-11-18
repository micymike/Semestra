/**
 * Note sources for AI Tutor answers.
 *
 * Whenever the tutor's prompt includes uploaded-note content — via an
 * @-mention, an attached document, or auto-retrieved vault notes — the send
 * records WHICH notes were injected so the answer can show a "Sources" row.
 * Deterministic by design: these are the notes that actually rode along in
 * the prompt, never titles the model free-associated, so a source chip can
 * never cite a note that was not consulted.
 */

export type TutorNoteSourceVia = 'mention' | 'attached' | 'vault';

export interface TutorNoteSource {
  /** files.id for vault/mentioned notes; `attached:<name>` for ad-hoc uploads. */
  id: string;
  title: string;
  /** Short passage that was fed to the model (shown on chip expand). */
  excerpt?: string;
  /** Full note text for the source sheet (in-memory; trimmed on load). */
  content?: string;
  via: TutorNoteSourceVia;
}

/** Chips stay readable: explicit references first, then vault retrievals. */
export const TUTOR_NOTE_SOURCE_LIMIT = 6;

const MAX_EXCERPT_CHARS = 300;

/** Collapse whitespace and cap length for chip-expansion display. */
export function toExcerpt(text: string | null | undefined): string | undefined {
  const clean = (text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return undefined;
  return clean.length > MAX_EXCERPT_CHARS ? `${clean.slice(0, MAX_EXCERPT_CHARS)}…` : clean;
}

export function collectNoteSources(parts: {
  mentioned?: Array<{ id: string; title: string; excerpt?: string }>;
  attached?: { id: string; title: string; excerpt?: string } | null;
  vault?: TutorNoteSource[];
}): TutorNoteSource[] {
  const out: TutorNoteSource[] = [];
  const seen = new Set<string>();
  const push = (source: TutorNoteSource) => {
    if (!source.id || seen.has(source.id) || out.length >= TUTOR_NOTE_SOURCE_LIMIT) return;
    seen.add(source.id);
    out.push(source);
  };
  for (const m of parts.mentioned || []) {
    push({ id: m.id, title: m.title || 'Untitled', excerpt: m.excerpt, via: 'mention' });
  }
  if (parts.attached) {
    push({ id: parts.attached.id, title: parts.attached.title || 'Attached document', excerpt: parts.attached.excerpt, via: 'attached' });
  }
  for (const v of parts.vault || []) push(v);
  return out;
}

/**
 * Validate sources read back from storage (Supabase JSONB / AsyncStorage).
 * Drops malformed entries instead of throwing — a corrupt row must never
 * break history rendering.
 */
export function parseNoteSources(value: unknown): TutorNoteSource[] {
  if (!Array.isArray(value)) return [];
  const out: TutorNoteSource[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const { id, title, excerpt, via, content } = item as Record<string, unknown>;
    if (typeof id !== 'string' || !id || typeof title !== 'string' || !title) continue;
    if (via !== 'mention' && via !== 'attached' && via !== 'vault') continue;
    out.push({
      id,
      title,
      ...(typeof excerpt === 'string' && excerpt ? { excerpt: excerpt.slice(0, 500) } : {}),
      // Full text survives a save/load round-trip (trimmed) so old answers
      // still verify; the sheet lazy-refetches when it's absent.
      ...(typeof content === 'string' && content.trim() ? { content: content.slice(0, 8000) } : {}),
      via,
    });
    if (out.length >= TUTOR_NOTE_SOURCE_LIMIT) break;
  }
  return out;
}
