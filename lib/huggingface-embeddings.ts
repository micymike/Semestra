import { BACKEND_URL } from './api-config';
import { supabase } from './supabase-client';

const API_BASE = BACKEND_URL;

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  let token = data.session?.access_token;

  // If token exists, try to use it. If the session is close to expiry
  // or missing, attempt a refresh so the backend doesn't reject it.
  if (!token) {
    const { data: refreshed } = await supabase.auth.refreshSession();
    token = refreshed.session?.access_token;
  }

  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export class HuggingFaceEmbeddings {
  async generateEmbedding(text: string): Promise<number[]> {
    const response = await fetch(`${API_BASE}/embeddings/generate`, {
      method: 'POST',
      headers: await authHeaders(),
      body: JSON.stringify({ text, provider: 'azure' }),
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) {
      throw new Error(result.message || result.error || 'Embedding generation failed');
    }

    return result.data.embedding;
  }

  async generateEmbeddings(texts: string[]): Promise<number[][]> {
    const response = await fetch(`${API_BASE}/embeddings/generate-batch`, {
      method: 'POST',
      headers: await authHeaders(),
      body: JSON.stringify({ texts, provider: 'azure' }),
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.success) {
      throw new Error(result.message || result.error || 'Batch embedding generation failed');
    }

    return result.data.embeddings;
  }

  getModelInfo() {
    return {
      model: 'backend-managed-embedding',
      dimensions: 384,
      provider: 'Semestra Backend',
      cost: 'Server-side controlled',
    };
  }
}

export const hfEmbeddings = new HuggingFaceEmbeddings();
