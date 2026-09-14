import { BACKEND_URL } from './api-config';
import { authorizedFetch } from './backend-auth';

const API_BASE = BACKEND_URL;

/** Reads `{message}`/`{error}` from a Nest error body, falling back to the status. */
async function failureMessage(response: Response, fallback: string): Promise<string> {
  const result = await response.json().catch(() => ({} as any));
  const detail = result?.message || result?.error;
  if (typeof detail === 'string' && detail.length > 0) return detail;
  return `${fallback} (HTTP ${response.status})`;
}

export class HuggingFaceEmbeddings {
  /**
   * Retry wrapper. The backend embedding call can fail transiently — Azure
   * returns 5xx, the Supabase token check hiccups, or the network blips — and
   * each failure cascades into a full semantic-search miss on the client.
   * A couple of quick retries absorb the vast majority of those without the
   * user ever seeing the Tier 1/2/3 fallback churn in the logs.
   */
  private async withRetry<T>(fn: () => Promise<T>, retries = 2): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt++) {
      try {
        return await fn();
      } catch (error) {
        lastError = error;
        if (attempt < retries) {
          await new Promise(resolve => setTimeout(resolve, 500 * (attempt + 1)));
        }
      }
    }
    throw lastError;
  }

  async generateEmbedding(text: string): Promise<number[]> {
    return this.withRetry(async () => {
      const response = await authorizedFetch(`${API_BASE}/embeddings/generate`, {
        method: 'POST',
        body: JSON.stringify({ text, provider: 'azure' }),
      });

      if (!response.ok) {
        throw new Error(await failureMessage(response, 'Embedding generation failed'));
      }

      const result = await response.json().catch(() => ({} as any));
      const embedding = result?.data?.embedding;
      if (!Array.isArray(embedding) || embedding.length === 0) {
        throw new Error('Embedding generation returned no vector');
      }
      return embedding;
    });
  }

  async generateEmbeddings(texts: string[]): Promise<number[][]> {
    return this.withRetry(async () => {
      const response = await authorizedFetch(`${API_BASE}/embeddings/generate-batch`, {
        method: 'POST',
        body: JSON.stringify({ texts, provider: 'azure' }),
      });

      if (!response.ok) {
        throw new Error(await failureMessage(response, 'Batch embedding generation failed'));
      }

      const result = await response.json().catch(() => ({} as any));
      const embeddings = result?.data?.embeddings;
      if (!Array.isArray(embeddings) || embeddings.length === 0) {
        throw new Error('Batch embedding generation returned no vectors');
      }
      return embeddings;
    });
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
