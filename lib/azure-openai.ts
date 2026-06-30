import { simpleFreeAI } from './simple-free-ai';
import { hfEmbeddings } from './huggingface-embeddings';

interface AzureOpenAIConfig {
  endpoint: string;
  apiKey: string;
  apiVersion: string;
  deploymentName: string;
  embeddingDeployment: string;
}

class AzureOpenAIClient {
  async chatCompletion(
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
    options?: { temperature?: number; maxTokens?: number; stream?: boolean },
  ) {
    return simpleFreeAI.chatCompletion(messages, 'general', {
      temperature: options?.temperature,
      maxTokens: options?.maxTokens,
    });
  }

  async createEmbedding(text: string | string[]) {
    if (Array.isArray(text)) {
      return { data: (await hfEmbeddings.generateEmbeddings(text)).map((embedding) => ({ embedding })) };
    }
    return { data: [{ embedding: await hfEmbeddings.generateEmbedding(text) }] };
  }
}

export const azureOpenAI = new AzureOpenAIClient();
export type { AzureOpenAIConfig };
