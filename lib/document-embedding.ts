/**
 * Document embedding self-heal.
 *
 * On request, embeds a document's chunks exactly once per app session — only
 * if it hasn't been embedded already. Used to recover uploads whose initial
 * AI processing failed (network blip, backend hiccup, stale file URL).
 */

import { BACKEND_URL } from './api-config';
import { supabase } from './supabase-client';

export interface EmbedCandidate {
  id: string;
  title: string;
  fileUrl?: string;
  unitId: string;
  fileType?: string;
}

export type EmbedResult =
  | { status: 'already_embedded' }
  | { status: 'processing' }
  | { status: 'started'; method: 'reindex' | 'process' }
  | { status: 'failed'; error: string };

// Single-flight + once-per-session guards so many files / repeated refreshes
// never double-trigger embedding for the same document.
const inFlight = new Set<string>();
const attempted = new Set<string>();

async function post(path: string, body?: unknown): Promise<{ ok: boolean; text: string }> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (session?.access_token) {
    headers.Authorization = `Bearer ${session.access_token}`;
  }
  const response = await fetch(`${BACKEND_URL}${path}`, {
    method: 'POST',
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  return { ok: response.ok, text: await response.text() };
}

/**
 * Ensure a document is embedded, exactly once per session (pass force: true to
 * override). Reads embedding job state first and only calls the backend when
 * the document genuinely has no (completed or running) embedding job.
 */
export async function ensureDocumentEmbedded(
  file: EmbedCandidate,
  opts: { force?: boolean } = {},
): Promise<EmbedResult> {
  if (attempted.has(file.id) && !opts.force) {
    return { status: 'already_embedded' };
  }
  if (inFlight.has(file.id)) {
    return { status: 'processing' };
  }
  inFlight.add(file.id);

  const finish = (result: EmbedResult): EmbedResult => {
    inFlight.delete(file.id);
    // Remember the attempt so we don't retry every refresh this session.
    attempted.add(file.id);
    return result;
  };

  try {
    // 1. Already embedded / currently embedding?
    const { data: jobs } = await supabase
      .from('embedding_jobs')
      .select('status')
      .eq('file_id', file.id);

    if (!opts.force) {
      if (jobs?.some((j) => j.status === 'processing')) {
        return finish({ status: 'processing' });
      }
      if (jobs?.some((j) => j.status === 'completed')) {
        return finish({ status: 'already_embedded' });
      }
    }

    // 2. Do we already have extracted text? Then re-embedding is cheap (no
    //    re-download). Otherwise run full process (download -> extract -> embed).
    const { data: row } = await supabase
      .from('files')
      .select('extracted_text')
      .eq('id', file.id)
      .maybeSingle();

    const hasText = !!(row?.extracted_text && row.extracted_text.trim().length > 0);

    const path = hasText
      ? `/file-extraction/reindex-embeddings/${encodeURIComponent(file.id)}`
      : '/file-extraction/process';

    const { ok, text } = hasText
      ? await post(path)
      : await post(path, {
          fileId: file.id,
          fileName: file.title,
          fileUrl: file.fileUrl || '',
          unitId: file.unitId,
          mimeType: (file.fileType || 'pdf').toLowerCase(),
        });

    if (!ok) {
      let detail = text;
      try {
        const parsed = JSON.parse(text);
        detail = parsed.error || parsed.message || text;
      } catch {
        /* keep raw text */
      }
      console.warn(`[EmbedOnDemand] Failed to embed ${file.id}:`, detail);
      return finish({ status: 'failed', error: String(detail) });
    }

    console.log(`[EmbedOnDemand] Triggered ${hasText ? 'reindex' : 'process'} for ${file.id}`);
    return finish({ status: 'started', method: hasText ? 'reindex' : 'process' });
  } catch (error: any) {
    console.warn(`[EmbedOnDemand] Error for ${file.id}:`, error?.message || error);
    return finish({ status: 'failed', error: error?.message || 'Unknown error' });
  }
}

/** Fire-and-forget convenience for lists of files. */
export function ensureDocumentsEmbedded(files: EmbedCandidate[]): void {
  for (const file of files) {
    ensureDocumentEmbedded(file).catch(() => {
      /* already surfaced inside ensureDocumentEmbedded */
    });
  }
}
