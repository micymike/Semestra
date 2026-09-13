/**
 * Embedding Client for Frontend Integration
 * Connects React Native app with NestJS embedding backend
 */

import { BACKEND_URL } from './api-config';
import { fileExtractionService } from './file-extraction-service';
import { supabase } from './supabase-client';

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export interface EmbeddingRequest {
  text: string;
  provider?: 'huggingface';
}

export interface BatchEmbeddingRequest {
  texts: string[];
  provider?: 'huggingface';
}

export interface SearchRequest {
  queryEmbedding: number[];
  threshold?: number;
}

export interface EmbeddingResponse {
  success: boolean;
  data?: {
    embedding: number[];
    dimensions: number;
    provider: string;
  };
  error?: string;
}

export interface BatchEmbeddingResponse {
  success: boolean;
  data?: {
    embeddings: number[][];
    count: number;
    dimensions: number;
    provider: string;
  };
  error?: string;
}

export interface SearchResponse {
  success: boolean;
  data?: {
    results: Array<{
      chunkText: string;
      similarity: number;
      fileId: string;
      chunkIndex: number;
      fileTitle: string;
    }>;
    count: number;
    threshold: number;
  };
  error?: string;
}

export interface SimilarityResponse {
  success: boolean;
  data?: {
    similarity: number;
    embedding1Length: number;
    embedding2Length: number;
  };
  error?: string;
}

/**
 * Embedding Client Class
 * Provides methods to interact with embedding endpoints
 */
export class EmbeddingClient {
  private baseUrl: string;

  constructor(baseUrl?: string) {
    this.baseUrl = baseUrl || BACKEND_URL || '';
  }

  /**
   * Generate embedding for a single text
   */
  async generateEmbedding(request: EmbeddingRequest): Promise<EmbeddingResponse> {
    try {
      const response = await fetch(`${BACKEND_URL}/embeddings/generate`, {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({
          text: request.text,
          provider: request.provider || 'huggingface',
        }),
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      return {
        success: true,
        data: {
          embedding: data.data.embedding,
          dimensions: data.data.dimensions,
          provider: data.data.provider,
        },
      };
    } catch (error) {
      console.error('[EmbeddingClient] Generate embedding error:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Generate embeddings for multiple texts
   */
  async generateBatchEmbeddings(request: BatchEmbeddingRequest): Promise<BatchEmbeddingResponse> {
    try {
      const response = await fetch(`${BACKEND_URL}/embeddings/generate-batch`, {
        method: 'POST',
        headers: await authHeaders(),
        body: JSON.stringify({
          texts: request.texts,
          provider: request.provider || 'huggingface',
        }),
      });

      const result = await response.json();
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      return {
        success: true,
        data: {
          embeddings: result.data.embeddings,
          count: result.data.count,
          dimensions: result.data.dimensions,
          provider: result.data.provider,
        },
      };
    } catch (error) {
      console.error('[EmbeddingClient] Generate batch embeddings error:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Search for similar embeddings
   */
  async searchSimilarEmbeddings(request: SearchRequest): Promise<SearchResponse> {
    try {
      const response = await fetch(`${this.baseUrl}/embeddings/search`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      });

      const result = await response.json();
      
      if (!response.ok) {
        throw new Error(result.message || 'Failed to search embeddings');
      }

      return result;
    } catch (error) {
      console.error('[EmbeddingClient] Search error:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Calculate cosine similarity between two embeddings
   */
  async calculateSimilarity(embedding1: number[], embedding2: number[]): Promise<SimilarityResponse> {
    const result = await fileExtractionService.calculateSimilarity(embedding1, embedding2);
    
    // Transform response to match expected interface
    if (result.success && result.data) {
      return {
        success: true,
        data: {
          similarity: result.data.similarity,
          embedding1Length: embedding1.length,
          embedding2Length: embedding2.length,
        },
      };
    }
    
    return {
      success: false,
      error: result.error,
    };
  }

  /**
   * Generate embedding and search in one call
   */
  async semanticSearch(
    query: string,
    options: {
      provider?: 'huggingface';
      threshold?: number;
    } = {}
  ): Promise<SearchResponse> {
    try {
      // First generate embedding for the query
      const embeddingResult = await this.generateEmbedding({
        text: query,
        provider: options.provider,
      });

      if (!embeddingResult.success || !embeddingResult.data) {
        throw new Error(embeddingResult.error || 'Failed to generate query embedding');
      }

      // Then search with the embedding
      return this.searchSimilarEmbeddings({
        queryEmbedding: embeddingResult.data.embedding,
        threshold: options.threshold,
      });
    } catch (error) {
      console.error('[EmbeddingClient] Semantic search error:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Get health status of embedding service
   */
  async healthCheck(): Promise<{ success: boolean; message: string }> {
    return fileExtractionService.healthCheck();
  }
}

// Export singleton instance
export const embeddingClient = new EmbeddingClient();

// Export convenience functions
export const generateEmbedding = (text: string, provider?: EmbeddingRequest['provider']) =>
  embeddingClient.generateEmbedding({ text, provider });

export const generateBatchEmbeddings = (texts: string[], provider?: BatchEmbeddingRequest['provider']) =>
  embeddingClient.generateBatchEmbeddings({ texts, provider });

export const searchSimilarEmbeddings = (queryEmbedding: number[], threshold?: number) =>
  embeddingClient.searchSimilarEmbeddings({ queryEmbedding, threshold });

export const semanticSearch = (query: string, options?: Parameters<typeof embeddingClient.semanticSearch>[1]) =>
  embeddingClient.semanticSearch(query, options);

export const calculateSimilarity = (embedding1: number[], embedding2: number[]) =>
  embeddingClient.calculateSimilarity(embedding1, embedding2);
