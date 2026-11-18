/**
 * Per-note citation sources for NotebookLM-style [N] chips.
 *
 * Why this exists: the legacy vault blob ships the model titles, links and
 * 300-char snippets — not readable text — so citations pointed at a mush
 * nobody could verify ("all data in vault"). These sources carry REAL note
 * text (files.extracted_text, which the upload pipeline already fills),
 * ranked per query, numbered 1..N exactly as the prompt labels them.
 * The client stores the same array on the message, so a tap opens the
 * very text the model cited — never a dump.
 */
import { supabase } from './supabase-client';

export interface NoteSource {
  id: string;
  title: string;
  content: string;
  /** True when explicitly @-mentioned (vs query-ranked fill). */
  pinned: boolean;
}

const DEFAULT_LIMIT = 5;
const MAX_CHARS_PER_NOTE = 2500;
const MIN_USABLE_CHARS = 200;

function queryTokens(query: string): string[] {
  return (query || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);
}

function titleOverlap(title: string, tokens: string[]): number {
  const lower = (title || '').toLowerCase();
  let score = 0;
  for (const t of tokens) {
    if (lower.includes(t)) score += t.length >= 6 ? 2 : 1;
  }
  return score;
}

interface FetchOpts {
  userId: string;
  query: string;
  unitId?: string | null;
  /** Explicitly @-mentioned file ids — always first, in order. */
  pinnedFileIds?: string[];
  limit?: number;
}

/**
 * Ranked note sources for one turn. Order = citation numbers:
 * pinned mentions first, then title-matched notes, then recent notes.
 * Never throws — an empty array just means "no citable sources this turn".
 */
export async function fetchNoteSourcesForQuery(opts: FetchOpts): Promise<NoteSource[]> {
  const { userId, query, unitId, pinnedFileIds = [], limit = DEFAULT_LIMIT } = opts;
  if (!userId) return [];
  try {
    const { data, error } = await supabase
      .from('files')
      .select('id, title, extracted_text, category, unit_id, created_at')
      .eq('uploader_id', userId)
      .not('extracted_text', 'is', null)
      .order('created_at', { ascending: false })
      .limit(24);
    if (error || !data) return [];

    const usable = (data as any[]).filter(
      (f) => typeof f.extracted_text === 'string' && f.extracted_text.trim().length >= MIN_USABLE_CHARS,
    );
    if (usable.length === 0) return [];

    const picked: any[] = [];
    const seen = new Set<string>();
    // 1. Pinned (@-mentioned) files first — explicit user intent, always kept.
    for (const pid of pinnedFileIds) {
      const f = usable.find((u) => String(u.id) === String(pid));
      if (f && !seen.has(String(f.id))) {
        seen.add(String(f.id));
        picked.push(f);
      }
    }
    // 2. Title keyword matches, same-unit preferred — BUT with a relevance
    // bar. Without it, a query matching nothing falls back to pure recency
    // and the sheet ends up citing random files ("Exam timetable" for a
    // Real Analysis question). Better no source than a fake one: the model
    // then correctly answers from general knowledge with no markers.
    const tokens = queryTokens(query);
    const rest = usable
      .filter((f) => !seen.has(String(f.id)))
      .map((f) => ({
        f,
        score:
          titleOverlap(f.title || '', tokens) * 10 +
          (unitId && f.unit_id === unitId ? 3 : 0),
      }))
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score || new Date(b.f.created_at).getTime() - new Date(a.f.created_at).getTime());
    for (const { f } of rest) {
      if (picked.length >= limit) break;
      seen.add(String(f.id));
      picked.push(f);
    }

    const pinnedIds = new Set(pinnedFileIds.map(String));
    return picked.slice(0, limit).map((f) => ({
      id: String(f.id),
      title: String(f.title || 'Untitled note').slice(0, 120),
      content: String(f.extracted_text).trim().slice(0, MAX_CHARS_PER_NOTE),
      pinned: pinnedIds.has(String(f.id)),
    }));
  } catch {
    return [];
  }
}
