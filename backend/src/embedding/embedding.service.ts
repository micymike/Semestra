import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const TARGET_DIMS = 384;

@Injectable()
export class EmbeddingService {
  private openRouterKey: string;
  private voyageKey: string;
  private geminiKey: string;

  private readonly OPENROUTER_MODEL = 'openai/text-embedding-3-small';
  private readonly VOYAGE_MODEL = 'voyage-3-lite';
  private readonly GEMINI_MODEL = 'text-embedding-004';

  constructor(private configService: ConfigService) {
    this.openRouterKey = this.configService.get<string>('OPENROUTER_API_KEY') ?? '';
    this.voyageKey = this.configService.get<string>('VOYAGE_API_KEY') ?? '';
    this.geminiKey = this.configService.get<string>('GEMINI_API_KEY') ?? '';

    if (!this.openRouterKey) {
      console.warn('[EmbeddingService] OPENROUTER_API_KEY not set');
    }
    if (!this.voyageKey) {
      console.warn('[EmbeddingService] VOYAGE_API_KEY not set');
    }
    if (!this.geminiKey) {
      console.warn('[EmbeddingService] GEMINI_API_KEY not set');
    }
  }

  async generateEmbedding(text: string, provider: string = 'openrouter'): Promise<number[]> {
    try {
      switch (provider) {
        case 'openrouter':
          return this.withFallback(text);
        case 'voyage':
          return this.generateVoyageEmbedding(text);
        case 'gemini':
          return this.generateGeminiEmbedding(text);
        default:
          return this.withFallback(text);
      }
    } catch (error) {
      console.error('[EmbeddingService] All providers exhausted:', error.message);
      throw new BadRequestException(`Failed to generate embedding: ${error.message}`);
    }
  }

  private async withFallback(text: string): Promise<number[]> {
    const providers = ['openrouter', 'voyage', 'gemini'] as const;

    for (const p of providers) {
      try {
        console.log(`[EmbeddingService] Trying provider=${p}`);
        let embedding: number[];
        switch (p) {
          case 'openrouter':
            embedding = await this.generateOpenRouterEmbedding(text);
            break;
          case 'voyage':
            embedding = await this.generateVoyageEmbedding(text);
            break;
          case 'gemini':
            embedding = await this.generateGeminiEmbedding(text);
            break;
        }
        console.log(`[EmbeddingService] SUCCESS provider=${p} dims=${embedding.length}`);
        return embedding;
      } catch (error) {
        console.warn(`[EmbeddingService] FAILED provider=${p}: ${error.message}. Trying next...`);
      }
    }

    throw new Error('All embedding providers failed');
  }

  private async generateOpenRouterEmbedding(text: string): Promise<number[]> {
    const response = await fetch('https://openrouter.ai/api/v1/embeddings', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.openRouterKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: this.OPENROUTER_MODEL,
        input: text,
        dimensions: TARGET_DIMS,
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`OpenRouter ${response.status}: ${body}`);
    }

    const json = await response.json();
    return json.data[0].embedding as number[];
  }

  private async generateVoyageEmbedding(text: string): Promise<number[]> {
    const response = await fetch('https://api.voyageai.com/v1/embeddings', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.voyageKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: this.VOYAGE_MODEL,
        input: text,
        output_dimension: TARGET_DIMS,
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Voyage ${response.status}: ${body}`);
    }

    const json = await response.json();
    return json.data[0].embedding as number[];
  }

  private async generateGeminiEmbedding(text: string): Promise<number[]> {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${this.GEMINI_MODEL}:embedContent?key=${this.geminiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: `models/${this.GEMINI_MODEL}`,
          content: { parts: [{ text }] },
          outputDimensionality: TARGET_DIMS,
        }),
      },
    );

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Gemini ${response.status}: ${body}`);
    }

    const json = await response.json();
    return json.embedding.values as number[];
  }

  async generateBatchEmbeddings(texts: string[], provider: string = 'openrouter'): Promise<number[][]> {
    const embeddings: number[][] = [];
    const batchSize = 10;

    for (let i = 0; i < texts.length; i += batchSize) {
      const batch = texts.slice(i, i + batchSize);
      const batchPromises = batch.map(text => this.generateEmbedding(text, provider));
      const batchEmbeddings = await Promise.all(batchPromises);
      embeddings.push(...batchEmbeddings);

      if (i + batchSize < texts.length) {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }

    return embeddings;
  }

  calculateCosineSimilarity(embedding1: number[], embedding2: number[]): number {
    if (embedding1.length !== embedding2.length) {
      throw new Error('Embeddings must have the same length');
    }

    let dotProduct = 0;
    let norm1 = 0;
    let norm2 = 0;

    for (let i = 0; i < embedding1.length; i++) {
      dotProduct += embedding1[i] * embedding2[i];
      norm1 += embedding1[i] * embedding1[i];
      norm2 += embedding2[i] * embedding2[i];
    }

    return dotProduct / (Math.sqrt(norm1) * Math.sqrt(norm2));
  }

  async searchSimilarEmbeddings(queryEmbedding: number[], threshold: number = 0.7): Promise<any[]> {
    return [];
  }
}
