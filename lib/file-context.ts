/**
 * Shared @-mention file context for the AI Tutor screen and modal.
 *
 * Fetching a mentioned file's text (embedded content or fresh extraction)
 * is expensive, so results are cached in memory for 10 minutes — repeated
 * questions about the same note don't re-run extraction every message.
 */

import { enhancedAIContext } from './enhanced-ai-context.service';
import { supabase } from './supabase-client';
import { vaultAIContext } from './vault-ai-context.service';

const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX_ENTRIES = 20;

interface CacheEntry {
  text: string;
  expires: number;
}

const fileTextCache = new Map<string, CacheEntry>();

export function getCachedFileText(fileId: string): string | null {
  const entry = fileTextCache.get(fileId);
  if (!entry) return null;
  if (entry.expires <= Date.now()) {
    fileTextCache.delete(fileId);
    return null;
  }
  return entry.text;
}

export function setCachedFileText(fileId: string, text: string): void {
  fileTextCache.set(fileId, { text, expires: Date.now() + CACHE_TTL_MS });
  if (fileTextCache.size > CACHE_MAX_ENTRIES) {
    const oldest = fileTextCache.keys().next();
    if (!oldest.done) fileTextCache.delete(oldest.value);
  }
}

export function clearFileTextCache(): void {
  fileTextCache.clear();
}

export interface MentionedFile {
  id: string;
  label?: string;
  title?: string;
}

interface FileRow {
  title: string;
  description?: string | null;
  file_url?: string | null;
  file_type?: string | null;
  category?: string | null;
}

function truncate(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}…`;
}

/**
 * Build the retrieved-document context for @-mentioned files. Returns "" when
 * there is nothing usable. Never throws — per-file failures are logged and
 * skipped so one bad file can't break the whole send.
 */
export async function fetchMentionedFileContext(
  mentionedFiles: MentionedFile[],
  unitId: string | undefined,
  maxCharsPerFile = 3000,
): Promise<string> {
  if (!mentionedFiles || mentionedFiles.length === 0) return '';
  const blocks: string[] = [];

  for (const file of mentionedFiles) {
    try {
      let fileContent = getCachedFileText(file.id);
      let fileData: FileRow | null = null;

      if (fileContent == null) {
        const { data } = await supabase
          .from('files')
          .select('title, description, file_url, file_type, category')
          .eq('id', file.id)
          .single();
        fileData = (data as FileRow | null) ?? null;
        if (!fileData) continue;

        const processResult = await enhancedAIContext.processFileForAI(
          file.id,
          fileData.title,
          fileData.file_url || '',
          unitId || '',
          fileData.file_type || 'application/pdf',
        );
        fileContent =
          processResult.success && processResult.extractedText
            ? processResult.extractedText
            : await vaultAIContext.getEmbeddedContent(file.id);
        setCachedFileText(file.id, fileContent || '');
      } else {
        // Cached text hit — still need the metadata row for the header.
        const { data } = await supabase
          .from('files')
          .select('title, description, file_url, file_type, category')
          .eq('id', file.id)
          .single();
        fileData = (data as FileRow | null) ?? null;
      }

      const title = fileData?.title || file.title || 'Untitled file';
      let block = `File: ${title}\nType: ${fileData?.file_type || 'Document'}\nCategory: ${fileData?.category || 'General'}\n`;
      if (fileContent && fileContent.length > 0) {
        block += `Content:\n${truncate(fileContent, maxCharsPerFile)}\n`;
      } else if (fileData?.description) {
        block += `Description: ${fileData.description}\n`;
      } else {
        block += `Link: ${fileData?.file_url || 'N/A'}\n`;
      }
      blocks.push(block);
    } catch (err) {
      console.error(`[FileContext] Failed to fetch file ${file.id}:`, err);
    }
  }

  return blocks.join('\n---\n');
}
