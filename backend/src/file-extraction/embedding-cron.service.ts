import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { FileExtractionService } from './file-extraction.service';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class EmbeddingCronService {
  private readonly logger = new Logger(EmbeddingCronService.name);
  private isRunning = false;

  constructor(
    private readonly fileExtractionService: FileExtractionService,
    private readonly supabaseService: SupabaseService,
  ) {}

  /**
   * Every 30 minutes, find and process:
   * 1. Files with extracted text but no embeddings (reindex)
   * 2. Files stuck in 'processing' or 'failed' status (re-extract + embed)
   */
  @Cron(CronExpression.EVERY_30_MINUTES)
  async handleEmbeddingBackfill() {
    if (this.isRunning) {
      this.logger.warn('[EmbeddingCron] Already running, skipping this cycle');
      return;
    }

    this.isRunning = true;
    const startTime = Date.now();

    try {
      // Task 1: Reindex files that have text but no embeddings (max 10 per cycle)
      this.logger.log('[EmbeddingCron] === Starting embedding backfill ===');
      const reindexResult = await this.fileExtractionService.reindexAllEmbeddings(undefined, 10);
      this.logger.log(
        `[EmbeddingCron] Reindex: ${reindexResult.succeeded}/${reindexResult.processed} succeeded, ${reindexResult.failed} failed, ${reindexResult.total} total needing`,
      );

      // Task 2: Re-process files stuck in 'failed' or null status (full extraction pipeline)
      const retried = await this.retryFailedFiles();
      this.logger.log(
        `[EmbeddingCron] Retry: ${retried.processed} files re-processed, ${retried.skipped} skipped`,
      );

      const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);
      this.logger.log(`[EmbeddingCron] === Cycle complete in ${elapsed}s ===`);
    } catch (error) {
      this.logger.error('[EmbeddingCron] Cycle failed:', error);
    } finally {
      this.isRunning = false;
    }
  }

  /**
   * Find files that failed extraction or never completed,
   * then re-run the full processFile pipeline.
   */
  private async retryFailedFiles(): Promise<{ processed: number; skipped: number }> {
    let processed = 0;
    let skipped = 0;

    try {
      // Find files with status 'failed' or NULL (never processed)
      // Oct 10: also sweep 'pending' older than 30min — direct uploads create
      // rows without triggering extraction, so pending+no-text files were
      // stranded forever (invisible to both this query and reindex).
      const stuckCutoff = new Date(Date.now() - 30 * 60 * 1000).toISOString();
      const { data: failedFiles, error } = await this.supabaseService.getClient()
        .from('files')
        .select('id, title, file_url, unit_id, file_type, processing_status, uploader_id, created_at')
        .or('processing_status.is.null,processing_status.eq.failed')
        .not('file_url', 'is', null)
        .order('created_at', { ascending: false })
        .limit(20); // Max 20 per cycle to avoid overload

      if (error) {
        this.logger.error('[EmbeddingCron] Failed to query files:', error.message);
        return { processed: 0, skipped: 0 };
      }

      // Stuck pendings: extraction never ran (upload marked the row without
      // processing, or the client never called /process).
      const { data: stuckPending } = await this.supabaseService.getClient()
        .from('files')
        .select('id, title, file_url, unit_id, file_type, processing_status, uploader_id, created_at')
        .or('processing_status.eq.pending,processing_status.eq.completed')
        .not('file_url', 'is', null)
        .is('extracted_text', null)
        .lt('created_at', stuckCutoff)
        .order('created_at', { ascending: false })
        .limit(10);

      const queue = [...(failedFiles ?? []), ...(stuckPending ?? [])];

      if (queue.length === 0) {
        this.logger.log('[EmbeddingCron] No failed/unprocessed files found');
        return { processed: 0, skipped: 0 };
      }

      this.logger.log(`[EmbeddingCron] Found ${queue.length} failed/unprocessed files (${stuckPending?.length ?? 0} stuck pending)`);

      // A file that keeps failing must not burn embedding API calls every
      // 30 minutes forever — cap retries to 5 per rolling 6-hour window.
      const retryWindowStart = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString();
      const MAX_RETRIES_PER_WINDOW = 5;

      for (const file of queue) {
        try {
          // Skip files without a URL
          if (!file.file_url) {
            skipped++;
            continue;
          }

          // Oct 10: images go through vision OCR (extractTextFromImage), so
          // only video/audio are skipped. Legacy Supabase URLs (400 dead)
          // fail download and land as failed → capped by the retry window.
          const mimeType = file.file_type?.toLowerCase() || '';
          const titleLower = (file.title || '').toLowerCase();
          if (
            mimeType.startsWith('video/') ||
            mimeType.startsWith('audio/') ||
            titleLower.match(/\.(mp4|mov|avi|mkv|mp3|wav|m4a)$/)
          ) {
            skipped++;
            continue;
          }

          const { count: recentFailures, error: countError } = await this.supabaseService.getClient()
            .from('embedding_jobs')
            .select('id', { count: 'exact', head: true })
            .eq('file_id', file.id)
            .eq('status', 'failed')
            .gte('created_at', retryWindowStart);

          if (!countError && (recentFailures ?? 0) >= MAX_RETRIES_PER_WINDOW) {
            this.logger.warn(
              `[EmbeddingCron] Backing off on "${file.title}" — ${recentFailures} failed jobs in the last 6h. Will retry after the window rolls over.`,
            );
            skipped++;
            continue;
          }

          this.logger.log(`[EmbeddingCron] Re-processing: ${file.title} (${file.id})`);

          await this.fileExtractionService.processFile({
            fileId: file.id,
            fileName: file.title,
            fileUrl: file.file_url,
            unitId: file.unit_id,
            mimeType: file.file_type || 'application/pdf',
            uploaderId: (file as any).uploader_id ?? null,
          });

          processed++;
          this.logger.log(`[EmbeddingCron] ✅ Re-processed: ${file.title}`);

          // Small delay between files to avoid rate limits
          // Oct 10: 5s (was 2s) — the S0 tier 429s came from backfill bursts.
          await new Promise(resolve => setTimeout(resolve, 5000));
        } catch (error) {
          this.logger.warn(
            `[EmbeddingCron] ⚠️ Failed to re-process ${file.title}: ${error.message}`,
          );
          skipped++;
        }
      }
    } catch (error) {
      this.logger.error('[EmbeddingCron] retryFailedFiles error:', error);
    }

    return { processed, skipped };
  }

  /**
   * Manual trigger for immediate backfill
   */
  async triggerNow() {
    this.logger.log('[EmbeddingCron] Manual trigger');
    await this.handleEmbeddingBackfill();
  }
}
