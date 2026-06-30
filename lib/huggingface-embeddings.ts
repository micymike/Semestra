import { supabase } from './supabase-client';

const API_BASE = process.env.EXPO_PUBLIC_BACKEND_URL || process.env.EXPO_PUBLIC_FILE_EXTRACTION_URL || 'http://localhost:3001';

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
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
      body: JSON.stringify({ text, provider: 'openrouter' }),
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
      body: JSON.stringify({ texts, provider: 'openrouter' }),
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
