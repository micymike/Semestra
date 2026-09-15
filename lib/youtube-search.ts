import { BACKEND_URL } from "./api-config";

export interface YouTubeVideo {
  title: string;
  url: string;
  channel: string;
  duration: string;
  videoId: string;
  thumbnail: string;
}

const YOUTUBE_SUGGEST_PATTERN = /\[YOUTUBE_SUGGEST:\s*(.+?)\s*\]/i;

export function extractYouTubeSuggestion(text: string): { cleanedText: string; searchQuery: string | null } {
  const match = text.match(YOUTUBE_SUGGEST_PATTERN);
  if (!match) {
    return { cleanedText: text, searchQuery: null };
  }

  const searchQuery = match[1].trim();
  const cleanedText = text.replace(YOUTUBE_SUGGEST_PATTERN, "").trim();
  return { cleanedText, searchQuery };
}

export async function searchYouTube(query: string, maxResults: number = 3): Promise<YouTubeVideo[]> {
  try {
    const url = `${BACKEND_URL}/ai/youtube-search?q=${encodeURIComponent(query)}&max=${maxResults}`;
    const response = await fetch(url);

    if (!response.ok) {
      console.error("[YouTubeSearch] Request failed:", response.status);
      return [];
    }

    const data = await response.json();
    if (!data?.success || !data?.videos) {
      return [];
    }

    return data.videos.slice(0, maxResults);
  } catch (error) {
    console.error("[YouTubeSearch] Error:", error);
    return [];
  }
}

export async function processAIResponseWithYouTube(
  text: string
): Promise<{ text: string; videos: YouTubeVideo[] }> {
  const { cleanedText, searchQuery } = extractYouTubeSuggestion(text);

  if (!searchQuery) {
    return { text: cleanedText, videos: [] };
  }

  const videos = await searchYouTube(searchQuery, 3);
  return { text: cleanedText, videos };
}