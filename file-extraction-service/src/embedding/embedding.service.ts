import { Injectable, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleGenerativeAI } from '@google/generative-ai';
import OpenAI from 'openai';

@Injectable()
export class EmbeddingService {
  private googleAI: GoogleGenerativeAI;
  private openai: OpenAI;
  private azureOpenAI: OpenAI;

  constructor(private configService: ConfigService) {
    const googleApiKey = this.configService.get<string>('GOOGLE_AI_API_KEY');
    const openaiApiKey = this.configService.get<string>('OPENAI_API_KEY');
    const azureApiKey = this.configService.get<string>('AZURE_OPENAI_API_KEY');
    const azureEndpoint = this.configService.get<string>('AZURE_OPENAI_ENDPOINT');
    const azureEmbeddingDeployment = this.configService.get<string>('AZURE_OPENAI_EMBEDDING_DEPLOYMENT', 'text-embedding-3-small');
    const azureApiVersion = this.configService.get<string>('AZURE_OPENAI_API_VERSION', '2024-02-01');


    if (googleApiKey) {
      this.googleAI = new GoogleGenerativeAI(googleApiKey);
    }

    if (openaiApiKey) {
      this.openai = new OpenAI({
        apiKey: openaiApiKey,
      });
    }

    if (azureApiKey && azureEndpoint) {
      this.azureOpenAI = new OpenAI({
        apiKey: azureApiKey,
        baseURL: `${azureEndpoint}/openai/deployments/${azureEmbeddingDeployment}`,
        defaultQuery: { 'api-version': azureApiVersion },
        defaultHeaders: {
          'api-key': azureApiKey,
        },
      });
    }


  }

  async generateEmbedding(text: string, provider: 'openai' | 'google' | 'azure' | 'huggingface' = 'google'): Promise<number[]> {
    try {
      if (provider === 'azure' && this.azureOpenAI) {
        return await this.generateAzureOpenAIEmbedding(text);
      } else if (provider === 'openai' && this.openai) {
        return await this.generateOpenAIEmbedding(text);
      } else if (provider === 'google' && this.googleAI) {
        return await this.generateGoogleEmbedding(text);
      } else if (provider === 'huggingface') {
        return await this.generateHuggingFaceEmbedding(text);
      } else {
        // Fallback to available provider
        if (this.azureOpenAI) {
          return await this.generateAzureOpenAIEmbedding(text);
        } else if (this.openai) {
          return await this.generateOpenAIEmbedding(text);
        } else if (this.googleAI) {
          return await this.generateGoogleEmbedding(text);
        } else {
          return await this.generateHuggingFaceEmbedding(text);
        }
      }
    } catch (error) {
      console.error('Embedding generation error:', error);
      throw new BadRequestException(`Failed to generate embedding: ${error.message}`);
    }
  }

  private async generateHuggingFaceEmbedding(text: string): Promise<number[]> {
    const hfToken = this.configService.get<string>('HF_TOKEN');
    if (!hfToken) {
      throw new BadRequestException('HuggingFace token not configured');
    }

    const response = await fetch('https://api-inference.huggingface.co/pipeline/feature-extraction/sentence-transformers/all-MiniLM-L6-v2', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${hfToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        inputs: text,
        options: { wait_for_model: true }
      })
    });

    if (!response.ok) {
      throw new Error(`HuggingFace API error: ${response.status}`);
    }

    const embedding = await response.json();
    return Array.isArray(embedding[0]) ? embedding[0] : embedding;
  }

  private async generateAzureOpenAIEmbedding(text: string): Promise<number[]> {
    const embeddingDeployment = this.configService.get<string>('AZURE_OPENAI_EMBEDDING_DEPLOYMENT', 'text-embedding-3-small');
    
    const response = await this.azureOpenAI.embeddings.create({
      model: embeddingDeployment,
      input: text,
    });

    return response.data[0].embedding;
  }

  private async generateOpenAIEmbedding(text: string): Promise<number[]> {
    const model = this.configService.get<string>('EMBEDDING_MODEL', 'text-embedding-3-small');
    
    const response = await this.openai.embeddings.create({
      model,
      input: text,
    });

    return response.data[0].embedding;
  }

  private async generateGoogleEmbedding(text: string): Promise<number[]> {
    const apiKey = this.configService.get<string>('GOOGLE_AI_API_KEY');
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent?key=${apiKey}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: 'models/gemini-embedding-001',
          content: { parts: [{ text }] },
        }),
      },
    );

    if (!response.ok) {
      const err = await response.text();
      throw new Error(`Google embedding API error: ${response.status} ${err}`);
    }

    const data = await response.json();
    return data.embedding.values;
  }

  async generateBatchEmbeddings(texts: string[], provider: 'openai' | 'google' | 'azure' | 'huggingface' = 'google'): Promise<number[][]> {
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

  async searchSimilarEmbeddings(queryEmbedding: number[], threshold: number = 0.7): Promise<any[]> {
    // This would typically query your vector database
    // For now, returning empty array as placeholder
    return [];
  }
}