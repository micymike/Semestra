import { storage } from './storage';
import { BACKEND_URL } from './api-config';
import { supabase } from './supabase-client';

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
    const cacheKey = `${sourceId}_${style}_${targetPages || 1}`;
    const cache = (await storage.getRawData<Record<string, SummaryResult>>(SUMMARY_CACHE_KEY)) ?? {};

    const contentHash = hashContent(sourceContent + style + (targetPages || 1));
    const cached = cache[cacheKey];
    if (cached && hashContent(cached.sourceTitle + cached.style + cached.mainIdea) === contentHash) {
      return cached;
    }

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

    if (!response.ok) throw new Error('Summary generation failed');
    const result: SummaryResult = await response.json();

    cache[cacheKey] = result;
    await storage.saveRawData(SUMMARY_CACHE_KEY, cache);

    return result;
  },

  async getCachedSummary(sourceId: string, style: SummaryStyle): Promise<SummaryResult | null> {
    const cache = (await storage.getRawData<Record<string, SummaryResult>>(SUMMARY_CACHE_KEY)) ?? {};
    return cache[`${sourceId}_${style}`] ?? null;
  },

  async getAllSummariesForSource(sourceId: string): Promise<SummaryResult[]> {
    const cache = (await storage.getRawData<Record<string, SummaryResult>>(SUMMARY_CACHE_KEY)) ?? {};
    return Object.values(cache).filter(s => s.sourceId === sourceId);
  },

  async deleteSummary(sourceId: string, style: SummaryStyle): Promise<void> {
    const cache = (await storage.getRawData<Record<string, SummaryResult>>(SUMMARY_CACHE_KEY)) ?? {};
    delete cache[`${sourceId}_${style}`];
    await storage.saveRawData(SUMMARY_CACHE_KEY, cache);
  },

  estimateReadTime(text: string): number {
    const words = text.split(/\s+/).length;
    return Math.max(10, Math.round((words / 200) * 60));
  },

  formatSummary(result: SummaryResult): string {
    let formatted = `**Main Idea:** ${result.mainIdea}\n\n`;
    formatted += `**Key Points:**\n`;
    for (let i = 0; i < result.keyPoints.length; i++) {
      formatted += `${i + 1}. ${result.keyPoints[i]}\n`;
    }
    if (Object.keys(result.definitions).length > 0) {
      formatted += `\n**Key Terms:**\n`;
      for (const [term, def] of Object.entries(result.definitions)) {
        formatted += `- **${term}**: ${def}\n`;
      }
    }
    return formatted;
  },
};