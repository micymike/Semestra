import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { RedisService } from '../common/redis/redis.service';
import * as crypto from 'crypto';

@Injectable()
export class EmbeddingService {
  private readonly logger = new Logger(EmbeddingService.name);
  private readonly azureEndpoint: string;
  private readonly azureApiKey: string;
  private readonly deploymentName: string;

  constructor(
    private configService: ConfigService,
    private redisService: RedisService,
  ) {
    this.azureEndpoint = this.configService.get<string>('AZURE_EMBEDDING_ENDPOINT');
    this.azureApiKey = this.configService.get<string>('AZURE_EMBEDDING_API_KEY');
    this.deploymentName = this.configService.get<string>('AZURE_EMBEDDING_DEPLOYMENT') || 'text-embedding-3-small';

    if (!this.azureEndpoint || !this.azureApiKey) {
      this.logger.warn('Azure OpenAI embedding credentials not configured');
    }
  }

  private hashText(text: string): string {
    return crypto.createHash('sha256').update(text.toLowerCase().trim()).digest('hex').substring(0, 32);
  }

  async generateEmbedding(text: string, provider: 'azure' = 'azure'): Promise<number[]> {
    // Check cache first
    const textHash = this.hashText(text);
    const cached = await this.redisService.getEmbedding(textHash);
    if (cached) {
      this.logger.debug(`Cache hit for embedding: ${textHash}`);
      return cached;
    }

    try {
      const embedding = await this.generateAzureEmbedding(text);
      // Cache the result
      await this.redisService.setEmbedding(textHash, embedding);
      return embedding;
    } catch (error) {
      this.logger.error('Embedding generation error:', error);
      throw new BadRequestException(`Failed to generate embedding: ${error.message}`);
    }
  }

  private async generateAzureEmbedding(text: string): Promise<number[]> {
    try {
      const response = await axios.post(
        `${this.azureEndpoint}deployments/${this.deploymentName}/embeddings?api-version=2023-05-15`,
        {
          input: text,
        },
        {
          headers: {
            'Content-Type': 'application/json',
            'api-key': this.azureApiKey,
          },
        }
      );

      const embedding = response.data.data[0].embedding;
      return embedding;
    } catch (error) {
      this.logger.error('Azure OpenAI SDK error:', error?.response?.data || error.message);
      throw new Error(`Azure OpenAI API error: ${error.message}`);
    }
  }

  async generateBatchEmbeddings(texts: string[], provider: 'azure' = 'azure'): Promise<number[][]> {
    const embeddings: number[][] = [];
    
    // Process in batches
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

  async searchSimilarEmbeddings(queryEmbedding: number[], threshold: number = 0.7): Promise<any[]> {
    // This would typically query your vector database
    // Placeholder implementation - returns empty array
    return [];
  }
}
