/**
 * Per-note citation sources for NotebookLM-style [N] chips.
 *
 * Retrieval order (Phase 1 hybrid port of sp-ai-assistant):
 *   1. pinned (@-mentioned) files — explicit user intent, always kept;
 *   2. hybrid evidence — vector cosine + FTS + trigram, fused and gated
 *      server-side, so only notes that actually match ride the prompt;
 *   3. title-match fill — same-unit/topic-titled notes when the gate leaves
 *      budget; still behind a relevance bar (no recency junk).
 *
 * Every source carries REAL note text, numbered 1..N exactly as the prompt
 * labels them. The client stores the same array on the message, so a tap
 * opens the very text the model cited — never a dump. Never throws: an
 * empty array just means "no citable sources this turn" and the model
 * correctly answers from general knowledge with no markers.
 */
import { supabase } from './supabase-client';
import { BACKEND_URL } from './api-config';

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
const HYBRID_TIMEOUT_MS = 8000;
const QUERY_STOP_WORDS = new Set([
  'about', 'an', 'and', 'are', 'can', 'could', 'describe', 'did', 'do', 'document',
  'does', 'explain', 'file', 'for', 'from', 'how', 'i', 'in', 'is', 'it', 'me',
  'my', 'of', 'on', 'or', 'please', 'read', 'show', 'tell', 'that', 'the', 'their',
  'this', 'to', 'use', 'using', 'what', 'when', 'where', 'which', 'who', 'why',
  'with', 'would', 'you', 'your', 'pdf', 'docx', 'note', 'notes',
]);

function queryTokens(query: string): string[] {
  return (query || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !QUERY_STOP_WORDS.has(t));
}

function titleOverlap(title: string, tokens: string[]): number {
  const titleTokens = new Set((title || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  let score = 0;
  for (const t of tokens) {
    if (titleTokens.has(t)) score += t.length >= 6 ? 2 : 1;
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

type FileRow = {
  id: string;
  title: string;
  extracted_text: string;
  unit_id?: string | null;
  created_at?: string;
};

function toSource(f: FileRow, pinned: boolean): NoteSource {
  return {
    id: String(f.id),
    title: String(f.title || 'Untitled note').slice(0, 120),
    content: String(f.extracted_text).trim().slice(0, MAX_CHARS_PER_NOTE),
    pinned,
  };
}

function usableRows(data: unknown): FileRow[] {
  if (!Array.isArray(data)) return [];
  return (data as any[]).filter(
    (f) => typeof f?.extracted_text === 'string' && f.extracted_text.trim().length >= MIN_USABLE_CHARS,
  ) as FileRow[];
}

async function fetchTextsByIds(ids: string[]): Promise<Map<string, FileRow>> {
  const out = new Map<string, FileRow>();
  const uniq = [...new Set(ids.map(String))].filter(Boolean);
  if (uniq.length === 0) return out;
  try {
    const { data } = await supabase
      .from('files')
      .select('id, title, extracted_text, unit_id, created_at')
      .in('id', uniq);
    for (const f of usableRows(data)) out.set(String(f.id), f);
  } catch {
    // Fall through — missing texts just don't become sources.
  }
  return out;
}

interface HybridHit {
  id: string;
  title: string;
}

/** Evidence-gated server retrieval. [] on any failure (caller falls back). */
async function hybridFileIds(
  query: string,
  unitId: string | null | undefined,
  limit: number,
): Promise<HybridHit[]> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (!token) return [];
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), HYBRID_TIMEOUT_MS);
    try {
      const res = await fetch(`${BACKEND_URL}/embeddings/hybrid-search`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, unitId: unitId || undefined, topK: limit * 2 }),
        signal: ctrl.signal as any,
      });
      if (!res.ok) return [];
      const json = await res.json();
      const results = json?.data?.results;
      if (!Array.isArray(results)) return [];
      const seen = new Set<string>();
      const out: HybridHit[] = [];
      for (const r of results) {
        const id = String(r?.fileId || '');
        if (!id || seen.has(id)) continue;
        seen.add(id);
        out.push({ id, title: String(r?.title || 'Untitled note') });
        if (out.length >= limit) break;
      }
      return out;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return [];
  }
}

function titleRanked(
  usable: FileRow[],
  tokens: string[],
  unitId: string | null | undefined,
  seen: Set<string>,
  limit: number,
  ownIds?: Set<string>,
): FileRow[] {
  const ranked = usable
    .filter((f) => !seen.has(String(f.id)))
    .map((f) => ({
      f,
      score:
        titleOverlap(f.title || '', tokens) * 10 +
        (unitId && f.unit_id === unitId ? 3 : 0),
    }))
    // Relevance bar: a title match is required. Without it, a query that
    // matches nothing falls back to pure recency and the sheet ends up
    // citing random files. Better no source than a fake one.
    .filter(({ score, f }) => score > 0 && titleOverlap(f.title || '', tokens) > 0)
    .sort((a, b) => b.score - a.score || (ownIds && (ownIds.has(String(b.f.id)) ? 1 : 0) - (ownIds.has(String(a.f.id)) ? 1 : 0)) || new Date(b.f.created_at || 0).getTime() - new Date(a.f.created_at || 0).getTime());
  const out: FileRow[] = [];
  for (const { f } of ranked) {
    if (out.length >= limit) break;
    seen.add(String(f.id));
    out.push(f);
  }
  return out;
}

/**
 * Ranked note sources for one turn. Order = citation numbers:
 * pinned mentions, hybrid evidence, title-matched fill.
 * Never throws — an empty array just means "no citable sources this turn".
 */
export async function fetchNoteSourcesForQuery(opts: FetchOpts): Promise<NoteSource[]> {
  const { userId, query, unitId, pinnedFileIds = [], limit = DEFAULT_LIMIT } = opts;
  if (!userId) return [];
  try {
    const picked: NoteSource[] = [];
    const seen = new Set<string>();
    const need = Math.max(limit, 1);

    // 1. Pinned (@-mentioned) files first — explicit user intent, always kept.
    if (pinnedFileIds.length > 0) {
      const texts = await fetchTextsByIds(pinnedFileIds);
      for (const pid of pinnedFileIds) {
        const f = texts.get(String(pid));
        if (f && !seen.has(String(f.id))) {
          seen.add(String(f.id));
          picked.push(toSource(f, true));
          if (picked.length >= need) return picked;
        }
      }
      // An @mention is an explicit source choice. Don't dilute it with
      // unrelated hybrid/title matches from the rest of the student's vault.
      return picked.slice(0, need);
    }

    const tokens = queryTokens(query);
    // Vague requests such as "can you read this document" are not a useful
    // retrieval query. Returning no auto-sources is safer than injecting junk.
    if (tokens.length === 0) return picked;

    // 2. Hybrid evidence (vector + FTS + trigram, threshold-gated server-side).
    const hybrid = await hybridFileIds(query, unitId || null, need);
    if (hybrid.length > 0) {
      const missing = hybrid.map((h) => h.id).filter((id) => ![...seen].includes(id));
      const texts = await fetchTextsByIds(missing);
      for (const h of hybrid) {
        if (picked.length >= need) break;
        if (seen.has(h.id)) continue;
        const f = texts.get(h.id);
        if (!f) continue;
        seen.add(h.id);
        picked.push({ ...toSource(f, false), title: h.title || toSource(f, false).title });
        if (picked.length >= need) return picked;
      }
    }

    // 3. Title-match fill from recent vault + community notes
    // (relevance-barred). Community rows are readable via the community
    // RLS policy and ranked exactly like own notes — own copies win ties.
    if (picked.length < need) {
      const [{ data }, { data: shared }] = await Promise.all([
        supabase
          .from('files')
          .select('id, title, extracted_text, unit_id, created_at')
          .eq('uploader_id', userId)
          .not('extracted_text', 'is', null)
          .order('created_at', { ascending: false })
          .limit(24),
        supabase
          .from('files')
          .select('id, title, extracted_text, unit_id, created_at')
          .eq('ownership_scope', 'community')
          .neq('category', 'OTHER')
          .not('category', 'is', null)
          .not('extracted_text', 'is', null)
          .order('created_at', { ascending: false })
          .limit(30),
      ]);
      const ownIds = new Set(((data as any[]) || []).map((f: any) => String(f.id)));
      const combined = [...((data as any[]) || []), ...(((shared as any[]) || []).filter((f: any) => !ownIds.has(String(f.id))))];
      for (const f of titleRanked(usableRows(combined), tokens, unitId || null, seen, need - picked.length, new Set(combined.slice(0, (data as any[]).length).map((f: any) => String(f.id))))) {
        picked.push(toSource(f, false));
        if (picked.length >= need) break;
      }
    }

    return picked.slice(0, need);
  } catch {
    return [];
  }
}
