// HuggingFace Embeddings Service - Free Alternative to Azure OpenAI
// Uses sentence-transformers models for embeddings

import { HfInference } from '@huggingface/inference';

// API Keys
const HF_API_KEY = process.env.HF_API_KEY || process.env.HUGGINGFACE_API_KEY || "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";

// Initialize HuggingFace client
const hfClient = new HfInference(HF_API_KEY);

// Embedding model that works well for semantic search
const EMBEDDING_MODEL = "BAAI/bge-small-en-v1.5";

export class HuggingFaceEmbeddings {
  
  async generateEmbedding(text: string): Promise<number[]> {
    try {
      // Use the inference API directly for embeddings
      const response = await hfClient.featureExtraction({
        model: EMBEDDING_MODEL,
        inputs: [text],
      });

      // The response structure depends on the model
      let embedding: number[] = [];
      
      if (Array.isArray(response)) {
        // Handle array response
        if (response.length > 0 && response[0]) {
          embedding = response[0] as number[];
        }
      } else if (response && typeof response === 'object') {
        // Handle object response
        embedding = response as number[];
      }
      
      if (!Array.isArray(embedding) || embedding.length === 0) {
        throw new Error('Empty embedding received');
      }

      console.log(`[HF Embeddings] Generated embedding for ${text.length} chars, dimension: ${embedding.length}`);
      return embedding;
      
    } catch (error) {
      console.error('[HF Embeddings] Error generating embedding:', error);
      throw error;
    }
  }

  async generateEmbeddings(texts: string[]): Promise<number[][]> {
    const embeddings: number[][] = [];
    
    // Process in batches to avoid rate limits
    const batchSize = 5;
    for (let i = 0; i < texts.length; i += batchSize) {
      const batch = texts.slice(i, i + batchSize);
      
      try {
        const response = await hfClient.featureExtraction({
          model: EMBEDDING_MODEL,
          inputs: batch,
        });

        // Handle different response structures
        if (Array.isArray(response)) {
          // Array response - extract embeddings directly
          for (let j = 0; j < batch.length; j++) {
            const embedding = response[j] as number[];
            embeddings.push(embedding);
          }
        } else if (response && typeof response === 'object') {
          // Object response - extract embeddings
          const embedding = response as number[];
          embeddings.push(embedding);
        }

        // Rate limiting: wait between batches
        if (i + batchSize < texts.length) {
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
        
      } catch (error) {
        console.error(`[HF Embeddings] Error in batch ${Math.floor(i/batchSize)}:`, error);
        // Add empty embedding to maintain array length
        for (let j = 0; j < batch.length; j++) {
          embeddings.push([]);
        }
      }
    }
    
    console.log(`[HF Embeddings] Generated ${embeddings.length} embeddings in ${Math.ceil(texts.length/batchSize)} batches`);
    return embeddings;
  }

  // Get model info
  getModelInfo() {
    return {
      model: EMBEDDING_MODEL,
      dimensions: 384, // MiniLM-L6-v2 produces 384-dimensional vectors
      provider: 'HuggingFace',
      cost: 'Free (rate limited)',
    };
  }
}

// Export singleton
export const hfEmbeddings = new HuggingFaceEmbeddings();
