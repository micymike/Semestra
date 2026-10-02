import { Injectable, Logger } from '@nestjs/common';
import { exec } from 'child_process';
import { promisify } from 'util';
import { AiGatewayService } from './ai-gateway.service';
import { RedisService } from '../common/redis/redis.service';
import { createHash } from 'crypto';

const execAsync = promisify(exec);

export interface YouTubeVideo {
  title: string;
  url: string;
  channel: string;
  duration: string;
  videoId: string;
  thumbnail: string;
}

export interface YouTubeSearchResult {
  videos: YouTubeVideo[];
  query: string;
}

@Injectable()
export class YouTubeSearchService {
  private readonly logger = new Logger(YouTubeSearchService.name);
  private ytdlpBin: string | null = null;

  constructor(
    private readonly aiGateway: AiGatewayService,
    private readonly redis: RedisService,
  ) {}

  async judgeAndSearch(question: string): Promise<YouTubeVideo[]> {
    const trimmed = question.trim();
    if (!trimmed || trimmed.length < 5) return [];

    try {
      const judgePrompt = `You are a judge that decides if a student's question would benefit from a YouTube video explanation.

Respond with JSON only, no other text:
- If a video would help (e.g. math, science, programming, complex concepts, how-to, explanations of techniques): {"needsVideo": true, "query": "concise YouTube search query"}
- If no video needed (e.g. greetings, schedule, simple tasks, opinions, personal questions, app navigation): {"needsVideo": false, "query": ""}

Student question: "${trimmed.replace(/"/g, '\\"')}"`;

      const response = await this.aiGateway.complete({
        userId: 'youtube-judge',
        messages: [
          { role: 'system', content: 'Respond with valid JSON only. No markdown, no explanation.' },
          { role: 'user', content: judgePrompt },
        ],
        options: { temperature: 0, maxTokens: 100 },
      });

      const rawContent = response?.choices?.[0]?.message?.content || '';
      const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
      if (!jsonMatch) {
        this.logger.warn('Judge response had no JSON');
        return [];
      }

      const judgment = JSON.parse(jsonMatch[0]);
      this.logger.log(`Judge result for "${trimmed.substring(0, 50)}": ${JSON.stringify(judgment)}`);

      if (!judgment.needsVideo || !judgment.query) {
        return [];
      }

      const result = await this.search(judgment.query, 3);
      return result.videos;
    } catch (error: any) {
      this.logger.error(`Judge and search failed: ${error.message}`);
      return [];
    }
  }

  private async resolveYtDlp(): Promise<string> {
    if (this.ytdlpBin !== null) return this.ytdlpBin;

    try {
      await execAsync('yt-dlp --version', { timeout: 5000 });
      this.ytdlpBin = 'yt-dlp';
    } catch {
      try {
        await execAsync('python -m yt_dlp --version', { timeout: 5000 });
        this.ytdlpBin = 'python -m yt_dlp';
      } catch {
        try {
          await execAsync('python3 -m yt_dlp --version', { timeout: 5000 });
          this.ytdlpBin = 'python3 -m yt_dlp';
        } catch {
          this.ytdlpBin = 'yt-dlp';
        }
      }
    }

    this.logger.log(`Using yt-dlp command: ${this.ytdlpBin}`);
    return this.ytdlpBin;
  }

  async search(query: string, maxResults: number = 5): Promise<YouTubeSearchResult> {
    const sanitized = query.replace(/["\\$`]/g, '').trim();
    if (!sanitized) {
      return { videos: [], query: '' };
    }

    // Redis cache check (1hr TTL)
    const cacheKey = `yt-search:${createHash('sha256').update(sanitized + maxResults).digest('hex').slice(0, 16)}`;
    const cached = await this.redis.get<YouTubeSearchResult>(cacheKey);
    if (cached) {
      this.logger.debug(`YouTube search cache HIT for "${sanitized}"`);
      return cached;
    }

    const ytdlp = await this.resolveYtDlp();

    try {
      const searchQuery = `ytsearch${maxResults}:${sanitized}`;
      const command = `${ytdlp} "${searchQuery}" --flat-playlist -J --no-download`;

      this.logger.log(`Searching YouTube: "${sanitized}"`);

      const { stdout } = await execAsync(command, {
        timeout: 8000,
        maxBuffer: 1024 * 1024 * 5,
      });

      const data = JSON.parse(stdout);
      const entries = data?.entries || [];

      const videos: YouTubeVideo[] = entries
        .filter((e: any) => e && e.title && e.url)
        .map((e: any) => ({
          title: e.title,
          url: e.url,
          channel: e.channel || e.uploader || 'Unknown',
          duration: e.duration ? this.formatDuration(e.duration) : 'Unknown',
          videoId: e.id || '',
          thumbnail: e.id ? `https://img.youtube.com/vi/${e.id}/mqdefault.jpg` : (e.thumbnail || ''),
        }));

      this.logger.log(`Found ${videos.length} YouTube results for "${sanitized}"`);

      const result = { videos, query: sanitized };
      await this.redis.set(cacheKey, result, 3600);
      return result;
    } catch (error: any) {
      this.logger.error(`YouTube search failed: ${error.message}`);

      try {
        const fallbackCommand = `${ytdlp} "ytsearch${maxResults}:${sanitized}" --flat-playlist --print "%(title)s|||%(url)s|||%(channel)s|||%(duration)s|||%(id)s" --no-download`;
        const { stdout } = await execAsync(fallbackCommand, {
          timeout: 8000,
          maxBuffer: 1024 * 1024 * 5,
        });

        const lines = stdout.trim().split('\n').filter(Boolean);
        const videos: YouTubeVideo[] = lines.map((line) => {
          const [title, url, channel, duration, videoId] = line.split('|||');
          return {
            title: title || 'Unknown',
            url: url || '',
            channel: channel || 'Unknown',
            duration: duration ? this.formatDuration(parseInt(duration)) : 'Unknown',
            videoId: videoId || '',
            thumbnail: videoId ? `https://img.youtube.com/vi/${videoId}/mqdefault.jpg` : '',
          };
        }).filter((v) => v.url);

        const result = { videos, query: sanitized };
        await this.redis.set(cacheKey, result, 3600);
        return result;
      } catch (fallbackError: any) {
        this.logger.error(`YouTube fallback search also failed: ${fallbackError.message}`);
        return { videos: [], query: sanitized };
      }
    }
  }

  private formatDuration(seconds: number): string {
    if (!seconds || isNaN(seconds)) return 'Unknown';
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = seconds % 60;
    if (hrs > 0) return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }
}