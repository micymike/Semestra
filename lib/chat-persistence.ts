/**
 * Chat persistence extras — videos and attachment notes ride inside saved
 * message content as hidden fenced blocks, so Supabase history reloads
 * restore the full message (videos, attachment markers) with zero schema
 * changes. Decoders strip the fences for display and model history.
 */

import type { YouTubeVideo } from './youtube-search';

const VIDEOS_FENCE = 'videos-json';

function encodeVideosBlock(videos: YouTubeVideo[]): string {
  const slim = videos.slice(0, 5).map((v) => ({
    title: v.title,
    url: v.url,
    channel: v.channel,
    duration: v.duration,
    videoId: v.videoId,
    thumbnail: v.thumbnail,
  }));
  return '```' + VIDEOS_FENCE + '\n' + JSON.stringify(slim) + '\n```';
}

function decodeVideosBlock(content: string): { content: string; videos?: YouTubeVideo[] } {
  const pattern = new RegExp('```' + VIDEOS_FENCE + '\\s*\\n([\\s\\S]*?)```', 'g');
  let videos: YouTubeVideo[] | undefined;
  const stripped = content.replace(pattern, (_m, json: string) => {
    try {
      const parsed = JSON.parse(json);
      if (Array.isArray(parsed) && parsed.length > 0) {
        videos = parsed.filter(
          (v): v is YouTubeVideo =>
            v && typeof v.url === 'string' && typeof v.title === 'string',
        );
      }
    } catch {
      // Malformed block — drop it, keep the text.
    }
    return '';
  });
  return { content: stripped.trim(), videos };
}

/**
 * Append persistence fences for message extras. Display code must run
 * `decodeMessageExtras` on loaded content before rendering or prompting.
 */
export function encodeMessageExtras(
  content: string,
  extras: { videos?: YouTubeVideo[] },
): string {
  let out = content;
  if (extras.videos && extras.videos.length > 0) {
    out = `${out}\n\n${encodeVideosBlock(extras.videos)}`;
  }
  return out;
}

export function decodeMessageExtras(content: string): {
  content: string;
  videos?: YouTubeVideo[];
} {
  return decodeVideosBlock(content || '');
}

/**
 * Persisted marker for user messages that carried an image. Image bytes are
 * never stored — only the file name, so reloads stay honest about what the
 * tutor saw.
 */
export function withAttachedImageNote(content: string, imageName: string): string {
  const name = (imageName || 'image').slice(0, 80);
  return `${content}\n\n[Attached image: ${name}]`;
}

/**
 * Remove the persisted attachment marker before resending or prompting —
 * the marker describes history, but the image bytes only travel with the
 * original send.
 */
export function stripAttachedImageNote(content: string): string {
  return (content || '').replace(/\n\n\[Attached image: [^\]]{0,80}\]$/, '').trim();
}
