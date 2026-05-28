import { HfInference } from '@huggingface/inference';
import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class EmbeddingService {
  private hf: HfInference;

  constructor(private configService: ConfigService) {
    const hfToken = this.configService.get<string>('HF_TOKEN');
    if (!hfToken) {
      throw new Error('HuggingFace token not configured');
    }
    this.hf = new HfInference(hfToken);
  }

  async generateEmbedding(text: string, provider: 'huggingface' = 'huggingface'): Promise<number[]> {
    try {
      switch (provider) {
        case 'huggingface':
          return this.generateHuggingFaceEmbedding(text);
        default:
          return this.generateHuggingFaceEmbedding(text);
      }
    } catch (error) {
      console.error('Embedding generation error:', error);
      throw new BadRequestException(`Failed to generate embedding: ${error.message}`);
    }
  }

  private async generateHuggingFaceEmbedding(text: string): Promise<number[]> {
    try {
      // This automatically uses the correct, up-to-date endpoint
      const embedding = await this.hf.featureExtraction({
        model: 'sentence-transformers/all-MiniLM-L6-v2',
        inputs: text,
      });
      return embedding as number[];
    } catch (error) {
      console.error('HuggingFace SDK error:', error);
      throw new Error(`HuggingFace API error: ${error.message}`);
    }
  }

  async generateBatchEmbeddings(texts: string[], provider: 'huggingface' = 'huggingface'): Promise<number[][]> {
    const embeddings: number[][] = [];
    
    // Process in batches to avoid rate limits
    const batchSize = 10;
    for (let i = 0; i < texts.length; i += batchSize) {
      const batch = texts.slice(i, i + batchSize);
      const batchPromises = batch.map(text => this.generateEmbedding(text, provider));
      const batchEmbeddings = await Promise.all(batchPromises);
      embeddings.push(...batchEmbeddings);
      
      // Add delay between batches to respect rate limits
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

  /* let supabase = supabaseClient(
    this.configService.get<string>('SUPABASE_URL'),
  ); */

  async searchSimilarEmbeddings(queryEmbedding: number[], threshold: number = 0.7): Promise<any[]> {
    // This would typically query your vector database
   /*     async query_vector_db(embedding: number[], threshold: number): Promise<any[]> {
        select * from 'embeddings'
        where cosine_similarity(embedding, query_embedding) > threshold
        order by cosine_similarity(embedding, query_embedding) desc
        limit 10;
      } */
    // For now, returning empty array as placeholder
    return [];
  }
}
