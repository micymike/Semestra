/**
 * Attachment RAG — persistent per-conversation reference documents for the
 * AI tutor, queried with hybrid retrieval instead of prompt stuffing.
 *
 * Pipeline (per attachment):
 *   create:  text → structure-aware chunks (~900 chars, 150 overlap)
 *            → Azure 384-dim embeddings → ai_attachment_chunks
 *   retrieve: query (+chat context) → query embedding → cosine + BM25
 *            → RRF fusion → tight cosine gate → LLM rerank (Groq→Azure,
 *            bounded 6s, skipped for small docs) → top-K passages
 *
 * Design notes (education Q&A):
 *  - Hybrid BM25+dense beats pure cosine on definitions, names and formulas
 *    (exact lexical hits) while dense covers paraphrases ("explain that
 *    theorem about triangles" → Pythagoras).
 *  - HyDE was considered and rejected: the extra LLM call adds 1-2s before
 *    retrieval even starts. Instead the caller passes the last turn as
 *    chatContext, which is appended to the query embedding — cheap
 *    conversational disambiguation ("what about the second one?").
 *  - The reranker is listwise-LLM (Groq first for latency), only invoked
 *    when the candidate set is large enough to matter, and always
 *    degrades gracefully to the hybrid order.
 */

import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SupabaseService } from '../supabase/supabase.service';
import { EmbeddingService } from '../embedding/embedding.service';
import { AiGatewayService } from './ai-gateway.service';

const CHUNK_TARGET_CHARS = 900;
const CHUNK_OVERLAP_CHARS = 150;
const MAX_CHUNKS = 120;
const MAX_ATTACHMENT_CHARS = 60000;

const RRF_K = 60;
const CANDIDATE_POOL = 12;
const DEFAULT_TOP_K = 5;
const RERANK_TIMEOUT_MS = 6000;
const RERANK_MIN_CHUNKS = 9;

export interface CreateAttachmentInput {
  userId: string;
  conversationId?: string | null;
  name: string;
  text: string;
}

export interface RetrieveInput {
  userId: string;
  attachmentIds: string[];
  query: string;
  chatContext?: string | null;
  topK?: number;
}

export interface RetrievedPassage {
  attachmentId: string;
  attachmentName: string;
  chunkIndex: number;
  text: string;
  score: number;
}

/** Split on paragraph boundaries first, then pack to ~CHUNK_TARGET_CHARS. */
function chunkText(text: string): string[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const paragraphs = normalized.split(/\n{2,}/);
  const chunks: string[] = [];
  let current = '';

  const flush = () => {
    const trimmed = current.trim();
    if (trimmed.length >= 40) chunks.push(trimmed);
    current = trimmed.length > CHUNK_OVERLAP_CHARS ? trimmed.slice(-CHUNK_OVERLAP_CHARS) : '';
  };

  for (const paragraph of paragraphs) {
    // A single paragraph longer than the target gets hard-split with overlap.
    if (paragraph.length > CHUNK_TARGET_CHARS * 1.5) {
      flush();
      for (let i = 0; i < paragraph.length; i += CHUNK_TARGET_CHARS - CHUNK_OVERLAP_CHARS) {
        chunks.push(paragraph.slice(i, i + CHUNK_TARGET_CHARS).trim());
      }
      continue;
    }
    if ((current + '\n\n' + paragraph).length > CHUNK_TARGET_CHARS) flush();
    current = current ? `${current}\n\n${paragraph}` : paragraph;
  }
  flush();

  return chunks.slice(0, MAX_CHUNKS);
}

/** BM25 (k1=1.2, b=0.75) over the chunk set — exact lexical evidence. */
function bm25Scores(query: string, chunks: string[]): number[] {
  const k1 = 1.2;
  const b = 0.75;
  const queryTerms = query.toLowerCase().match(/[a-z0-9]+/g) || [];
  const docTerms = chunks.map((c) => c.toLowerCase().match(/[a-z0-9]+/g) || []);
  const avgDl = docTerms.reduce((s, t) => s + t.length, 0) / (docTerms.length || 1) || 1;
  const df = new Map<string, number>();
  for (const terms of docTerms) {
    for (const term of new Set(terms)) df.set(term, (df.get(term) || 0) + 1);
  }
  const N = chunks.length;

  return chunks.map((_, i) => {
    const terms = docTerms[i];
    const tf = new Map<string, number>();
    for (const t of terms) tf.set(t, (tf.get(t) || 0) + 1);
    let score = 0;
    for (const q of new Set(queryTerms)) {
      const f = tf.get(q) || 0;
      if (!f) continue;
      const n = df.get(q) || 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      score += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * (terms.length / avgDl)));
    }
    return score;
  });
}

@Injectable()
export class AttachmentRagService {
  private readonly logger = new Logger(AttachmentRagService.name);

  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly embeddingService: EmbeddingService,
    private readonly aiGateway: AiGatewayService,
    private readonly config: ConfigService,
  ) {}

  private get minCosine(): number {
    const v = Number(this.config.get<string>('ATTACHMENT_MIN_COSINE'));
    return Number.isFinite(v) && v > 0 && v < 1 ? v : 0.35;
  }

  private get rerankEnabled(): boolean {
    return (this.config.get<string>('ATTACHMENT_RERANK') ?? 'true') !== 'false';
  }

  async createAttachment(input: CreateAttachmentInput) {
    const text = input.text.slice(0, MAX_ATTACHMENT_CHARS);
    if (text.trim().length < 100) {
      throw new Error('Attachment text is too short to index');
    }

    const chunks = chunkText(text);
    if (chunks.length === 0) throw new Error('No indexable chunks found in attachment');

    const embeddings = await this.embeddingService.generateBatchEmbeddings(
      chunks,
      'azure',
      { userId: input.userId },
      // Interactive indexing: one user's one-off doc, not a backfill burst.
      { batchSize: 10, pacingMs: 300 },
    );

    const client = this.supabaseService.getClient();
    const { data: attachment, error: attachmentError } = await client
      .from('ai_attachments')
      .insert({
        user_id: input.userId,
        conversation_id: input.conversationId || null,
        name: input.name.slice(0, 200),
        char_count: text.length,
        chunk_count: chunks.length,
      })
      .select('id, name, chunk_count, char_count')
      .single();
    if (attachmentError || !attachment) {
      throw new Error(`Failed to create attachment: ${attachmentError?.message || 'unknown'}`);
    }

    const rows = chunks.map((chunkText_, i) => ({
      attachment_id: attachment.id,
      chunk_index: i,
      chunk_text: chunkText_,
      embedding: embeddings[i],
    }));
    // PostgREST batch insert (chunk count is small — ≤120 rows).
    const { error: chunksError } = await client.from('ai_attachment_chunks').insert(rows);
    if (chunksError) {
      await client.from('ai_attachments').delete().eq('id', attachment.id);
      throw new Error(`Failed to store attachment chunks: ${chunksError.message}`);
    }

    this.logger.log(`Indexed attachment ${attachment.id} (${chunks.length} chunks, ${text.length} chars)`);
    return attachment;
  }

  async retrieve(input: RetrieveInput): Promise<RetrievedPassage[]> {
    const ids = [...new Set(input.attachmentIds)].slice(0, 5);
    if (ids.length === 0 || !input.query.trim()) return [];
    const topK = Math.min(Math.max(input.topK || DEFAULT_TOP_K, 1), 8);

    const client = this.supabaseService.getClient();
    const { data: attachments, error } = await client
      .from('ai_attachments')
      .select('id, name, user_id')
      .in('id', ids);
    if (error || !attachments) throw new Error('Failed to load attachments');
    const owned = (attachments as any[]).filter((a) => a.user_id === input.userId);
    if (owned.length === 0) return [];

    const { data: chunkRows } = await client
      .from('ai_attachment_chunks')
      .select('attachment_id, chunk_index, chunk_text, embedding')
      .in('attachment_id', owned.map((a) => a.id));
    if (!chunkRows || chunkRows.length === 0) return [];

    // Conversational disambiguation without HyDE latency: embed the query
    // with the recent turn appended so follow-ups ("and the second step?")
    // land near their antecedents.
    const contextTail = (input.chatContext || '').slice(-500).trim();
    const embedQuery = contextTail ? `${input.query.trim()}\n${contextTail}` : input.query.trim();
    const queryVec = await this.embeddingService.generateEmbedding(embedQuery, 'azure', {
      userId: input.userId,
    });

    const nameById = new Map(owned.map((a: any) => [a.id, a.name as string]));
    interface Candidate {
      attachmentId: string;
      chunkIndex: number;
      text: string;
      cosine: number;
      bm25: number;
    }
    const candidates: Candidate[] = (chunkRows as any[]).map((row) => ({
      attachmentId: row.attachment_id,
      chunkIndex: row.chunk_index,
      text: row.chunk_text,
      cosine: this.embeddingService.calculateCosineSimilarity(queryVec, row.embedding as number[]),
      bm25: 0,
    }));

    // BM25 is computed per attachment (each doc is its own corpus).
    for (const attachment of owned) {
      const indices = candidates
        .map((c, i) => (c.attachmentId === (attachment as any).id ? i : -1))
        .filter((i) => i >= 0);
      const texts = indices.map((i) => candidates[i].text);
      const scores = bm25Scores(input.query, texts);
      indices.forEach((candidateIdx, j) => {
        candidates[candidateIdx].bm25 = scores[j];
      });
    }

    // RRF fusion of the two rankings, then the tight cosine gate. The gate
    // drops semantically-unrelated chunks even if they win on keywords —
    // junk context is worse than no context for a tutor.
    const byCosine = [...candidates].sort((a, b) => b.cosine - a.cosine);
    const byBm25 = [...candidates].sort((a, b) => b.bm25 - a.bm25);
    const rrf = new Map<Candidate, number>();
    byCosine.forEach((c, rank) => rrf.set(c, 1 / (RRF_K + rank + 1)));
    byBm25.forEach((c, rank) => rrf.set(c, (rrf.get(c) || 0) + 1 / (RRF_K + rank + 1)));

    const gated = candidates.filter((c) => c.cosine >= this.minCosine);
    const pool = (gated.length > 0 ? gated : [byCosine[0]])
      .sort((a, b) => (rrf.get(b) || 0) - (rrf.get(a) || 0))
      .slice(0, CANDIDATE_POOL);
    if (pool.length === 0) return [];

    // LLM rerank — only when the doc is big enough for precision to matter
    // and there are more candidates than slots. Bounded by a hard timeout;
    // any failure keeps the hybrid order.
    let ordered = pool;
    if (
      this.rerankEnabled &&
      candidates.length >= RERANK_MIN_CHUNKS &&
      pool.length > topK
    ) {
      try {
        const reranked = await Promise.race([
          this.aiGateway.rerankPassages(input.userId, input.query, pool.map((c) => c.text)),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), RERANK_TIMEOUT_MS)),
        ]);
        if (reranked && reranked.length > 0) {
          const byIndex = new Map(pool.map((c, i) => [i, c]));
          const reordered = reranked
            .map((i) => byIndex.get(i))
            .filter((c): c is Candidate => !!c);
          if (reordered.length > 0) ordered = reordered;
        }
      } catch (err) {
        this.logger.warn(`rerank failed, keeping hybrid order: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    return ordered.slice(0, topK).map((c) => ({
      attachmentId: c.attachmentId,
      attachmentName: nameById.get(c.attachmentId) || 'Attached document',
      chunkIndex: c.chunkIndex,
      text: c.text,
      score: Number(c.cosine.toFixed(4)),
    }));
  }

  /**
   * Neighborhood fetch for the citation viewer: the cited chunk plus the
   * chunks around it, so the student sees "what the notes say around that
   * source" (NotebookLM-style in-context preview). Range-capped to 9 chunks.
   */
  async chunkContext(
    userId: string,
    attachmentId: string,
    from: number,
    to: number,
  ): Promise<{ chunkIndex: number; text: string }[]> {
    const client = this.supabaseService.getClient();
    const { data: attachment } = await client
      .from('ai_attachments')
      .select('id, user_id')
      .eq('id', attachmentId)
      .maybeSingle();
    if (!attachment || (attachment as any).user_id !== userId) return [];

    const lo = Math.max(0, Math.floor(from) - 1);
    const hi = Math.min(lo + 8, Math.floor(to) + 1);
    const { data: rows } = await client
      .from('ai_attachment_chunks')
      .select('chunk_index, chunk_text')
      .eq('attachment_id', attachmentId)
      .gte('chunk_index', lo)
      .lte('chunk_index', hi)
      .order('chunk_index', { ascending: true });
    if (!rows) return [];
    return (rows as any[]).map((r) => ({ chunkIndex: r.chunk_index, text: r.chunk_text }));
  }
}