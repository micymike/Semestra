/** Built-in solo companion: a 3-hour deep-work study-with-me session. */
export const DEFAULT_BUDDY_VIDEO_ID = 'UXwJ9RwdyHs';

/** Extracts a YouTube video id from watch/share/shorts/embed URLs or a bare id. */
export function parseYouTubeId(input: string): string | null {
  const text = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(text)) return text;
  const match = text.match(/(?:youtube\.com\/(?:watch\?.*v=|shorts\/|live\/|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return match ? match[1] : null;
}

/** Privacy-enhanced muted-autoplay embed. Audio is always off. */
export function buddyEmbedUrl(id: string): string {
  return `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&mute=1&rel=0&playsinline=1`;
}
