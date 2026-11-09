import { BACKEND_URL } from './api-config';
import { supabase } from './supabase-client';

export type ImageSize = '1024x1024' | '1024x1792' | '1792x1024';

export interface GeneratedImage {
  id: string;
  prompt: string;
  imageUrl: string;
  size: ImageSize;
  created_at: string;
}

async function authHeaders(): Promise<Record<string, string>> {
  const { data: { session } } = await supabase.auth.getSession();
  const token = session?.access_token;
  if (!token) throw new Error('Not authenticated');
  return { Authorization: `Bearer ${token}` };
}

function apiMessage(rawBody: string, status: number, fallback: string): string {
  try {
    const data = JSON.parse(rawBody);
    return data?.message || fallback;
  } catch {
    return `${fallback} (${status})`;
  }
}

export const ImageService = {
  async generate(prompt: string, size: ImageSize): Promise<GeneratedImage> {
    const headers = await authHeaders();
    const res = await fetch(`${BACKEND_URL}/image/generate`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, size }),
    });
    if (!res.ok) throw new Error(apiMessage(await res.text(), res.status, 'Could not generate image'));
    return res.json();
  },

  async quota(): Promise<{ used: number; limit: number; remaining: number }> {
    const headers = await authHeaders();
    const res = await fetch(`${BACKEND_URL}/image/quota`, { headers });
    if (!res.ok) return { used: 0, limit: 3, remaining: 3 };
    return res.json();
  },

  async list(): Promise<GeneratedImage[]> {
    const headers = await authHeaders();
    const res = await fetch(`${BACKEND_URL}/image`, { headers });
    if (!res.ok) throw new Error(apiMessage(await res.text(), res.status, 'Could not load images'));
    return res.json();
  },
};
