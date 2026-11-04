import { storage } from './storage';
import { BACKEND_URL } from './api-config';
import { supabase } from './supabase-client';
import { apiErrorMessage } from './api-error';
import { formatSummaryForClipboard, formatSummaryForNote } from './summary-format';

export type SummaryStyle = 'bullet' | 'paragraph' | 'cornell' | 'key-terms';

export interface SummaryResult {
  summaryId: string;
  sourceId: string;
  sourceTitle: string;
  style: SummaryStyle;
  mainIdea: string;
  keyPoints: string[];
  definitions: Record<string, string>;
  detailedSummary?: string;
  targetPages?: number;
  estimatedReadTime: number;
  generatedAt: string;
  model: string;
}

const SUMMARY_CACHE_KEY = '@semestra_summary_cache';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const { data: { session } } = await supabase.auth.getSession();
  const token = session?.access_token;
  if (!token) throw new Error('Not authenticated');
  return {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`,
  };
}

function hashContent(content: string): string {
  let hash = 0;
  for (let i = 0; i < content.length; i++) {
    hash = ((hash << 5) - hash) + content.charCodeAt(i);
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

export const SummaryService = {
  async generate(
    sourceId: string,
    sourceContent: string,
    sourceTitle: string,
    style: SummaryStyle = 'bullet',
    targetPages?: number,
  ): Promise<SummaryResult> {
    const contentHash = hashContent(sourceContent + style + (targetPages || 1));
    const cacheKey = `${sourceId}_${style}_${targetPages || 1}_${contentHash}`;
    const cache = (await storage.getRawData<Record<string, SummaryResult>>(SUMMARY_CACHE_KEY)) ?? {};
    const cached = cache[cacheKey];
    if (cached) return cached;

    const headers = await getAuthHeaders();
    const response = await fetch(`${BACKEND_URL}/summary/generate`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        sourceId,
        sourceType: 'note',
        sourceContent: sourceContent.substring(0, 30000),
        sourceTitle,
        summaryStyle: style,
        targetPages,
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(apiErrorMessage(body, response.status, 'Summary generation failed'));
    }
    const result: SummaryResult = await response.json();

    cache[cacheKey] = result;
    await storage.saveRawData(SUMMARY_CACHE_KEY, cache);

    return result;
  },

  async getCachedSummary(sourceId: string, style: SummaryStyle): Promise<SummaryResult | null> {
    const cache = (await storage.getRawData<Record<string, SummaryResult>>(SUMMARY_CACHE_KEY)) ?? {};
    const prefix = `${sourceId}_${style}_`;
    return Object.entries(cache).find(([key]) => key.startsWith(prefix))?.[1] ?? null;
  },

  async getAllSummariesForSource(sourceId: string): Promise<SummaryResult[]> {
    const cache = (await storage.getRawData<Record<string, SummaryResult>>(SUMMARY_CACHE_KEY)) ?? {};
    return Object.values(cache).filter(s => s.sourceId === sourceId);
  },

  async deleteSummary(sourceId: string, style: SummaryStyle): Promise<void> {
    const cache = (await storage.getRawData<Record<string, SummaryResult>>(SUMMARY_CACHE_KEY)) ?? {};
    const prefix = `${sourceId}_${style}_`;
    for (const key of Object.keys(cache)) {
      if (key.startsWith(prefix) || key === `${sourceId}_${style}`) delete cache[key];
    }
    await storage.saveRawData(SUMMARY_CACHE_KEY, cache);
  },

  estimateReadTime(text: string): number {
    const words = text.split(/\s+/).length;
    return Math.max(10, Math.round((words / 200) * 60));
  },

  formatSummary(result: SummaryResult): string {
    return formatSummaryForClipboard(result);
  },

  /** Plain-text version for saved notes (no markdown markers). */
  formatSummaryForNote(result: SummaryResult): string {
    return formatSummaryForNote(result);
  },
};
