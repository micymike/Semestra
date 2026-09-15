import { Injectable, Logger } from '@nestjs/common';
import { exec } from 'child_process';
import { promisify } from 'util';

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

  async search(query: string, maxResults: number = 5): Promise<YouTubeSearchResult> {
    const sanitized = query.replace(/["\\$`]/g, '').trim();
    if (!sanitized) {
      return { videos: [], query: '' };
    }

    try {
      const searchQuery = `ytsearch${maxResults}:${sanitized}`;
      const command = `yt-dlp "${searchQuery}" --flat-playlist -J --no-download`;

      this.logger.log(`Searching YouTube: "${sanitized}"`);

      const { stdout } = await execAsync(command, {
        timeout: 15000,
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

      return { videos, query: sanitized };
    } catch (error: any) {
      this.logger.error(`YouTube search failed: ${error.message}`);

      try {
        const fallbackCommand = `yt-dlp "ytsearch${maxResults}:${sanitized}" --flat-playlist --print "%(title)s|||%(url)s|||%(channel)s|||%(duration)s|||%(id)s" --no-download`;
        const { stdout } = await execAsync(fallbackCommand, {
          timeout: 15000,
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

        return { videos, query: sanitized };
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