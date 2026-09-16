import { BACKEND_URL } from "./api-config";

export interface YouTubeVideo {
  title: string;
  url: string;
  channel: string;
  duration: string;
  videoId: string;
  thumbnail: string;
}

export async function suggestVideos(question: string): Promise<YouTubeVideo[]> {
  try {
    const response = await fetch(`${BACKEND_URL}/ai/suggest-videos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    });

    if (!response.ok) {
      console.error("[YouTubeSuggest] Request failed:", response.status);
      return [];
    }

    const data = await response.json();
    if (!data?.success || !data?.videos) {
      return [];
    }

    return data.videos;
  } catch (error) {
    console.error("[YouTubeSuggest] Error:", error);
    return [];
  }
}
