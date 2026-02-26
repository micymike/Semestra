// Azure OpenAI Configuration and Client Setup
import { OpenAI } from 'openai';

interface AzureOpenAIConfig {
  endpoint: string;
  apiKey: string;
  apiVersion: string;
  deploymentName: string;
  embeddingDeployment: string;
}

class AzureOpenAIClient {
  private client: OpenAI;
  private config: AzureOpenAIConfig;

  constructor() {
    this.config = {
      endpoint: process.env.AZURE_OPENAI_ENDPOINT!,
      apiKey: process.env.AZURE_OPENAI_API_KEY!,
      apiVersion: process.env.AZURE_OPENAI_API_VERSION || '2024-02-15-preview',
      deploymentName: process.env.AZURE_OPENAI_DEPLOYMENT_NAME!,
      embeddingDeployment: process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT!,
    };

    this.client = new OpenAI({
      apiKey: this.config.apiKey,
      baseURL: `${this.config.endpoint}/openai/deployments/${this.config.deploymentName}`,
      defaultQuery: { 'api-version': this.config.apiVersion },
      defaultHeaders: {
        'api-key': this.config.apiKey,
      },
    });
  }

  // Chat completion for Q&A and assistance
  async chatCompletion(
    messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
    options?: {
      temperature?: number;
      maxTokens?: number;
      stream?: boolean;
    }
  ) {
    try {
      const response = await this.client.chat.completions.create({
        model: this.config.deploymentName,
        messages,
        temperature: options?.temperature ?? 0.7,
        max_tokens: options?.maxTokens ?? 1000,
        stream: options?.stream ?? false,
      });

      return response;
    } catch (error) {
      console.error('Azure OpenAI chat completion error:', error);
      throw new Error('Failed to generate AI response');
    }
  }

  // Text embedding for document search and RAG
  async createEmbedding(text: string | string[]) {
    try {
      const embeddingClient = new OpenAI({
        apiKey: this.config.apiKey,
        baseURL: `${this.config.endpoint}/openai/deployments/${this.config.embeddingDeployment}`,
        defaultQuery: { 'api-version': this.config.apiVersion },
        defaultHeaders: {
          'api-key': this.config.apiKey,
        },
      });

      const response = await embeddingClient.embeddings.create({
        model: this.config.embeddingDeployment,
        input: text,
      });

      return response;
    } catch (error) {
      console.error('Azure OpenAI embedding error:', error);
      throw new Error('Failed to create embeddings');
    }
  }

  // Summarize announcements
  async summarizeAnnouncement(content: string) {
    const messages = [
      {
        role: 'system' as const,
        content: 'You are an AI assistant that summarizes academic announcements. Extract key points, deadlines, and action items in a clear, concise format.',
      },
      {
        role: 'user' as const,
        content: `Please summarize this academic announcement:\n\n${content}`,
      },
    ];

    const response = await this.chatCompletion(messages, {
      temperature: 0.3,
      maxTokens: 300,
    });

    const anyResponse = response as any;
    return anyResponse?.choices?.[0]?.message?.content || 'Unable to summarize';
  }

  // Extract deadlines from text
  async extractDeadlines(content: string) {
    const messages = [
      {
        role: 'system' as const,
        content: 'You are an AI assistant that extracts deadlines and important dates from academic content. Return dates in ISO format (YYYY-MM-DD) with a brief description.',
      },
      {
        role: 'user' as const,
        content: `Extract all deadlines and important dates from this text:\n\n${content}`,
      },
    ];

    const response = await this.chatCompletion(messages, {
      temperature: 0.1,
      maxTokens: 200,
    });

    const anyResponse = response as any;
    return anyResponse?.choices?.[0]?.message?.content || '';
  }

  // Generate file topics/tags
  async extractFileTopics(fileContent: string, fileName: string) {
    const messages = [
      {
        role: 'system' as const,
        content: 'You are an AI assistant that analyzes academic documents and suggests relevant topics and tags. Return 3-5 relevant tags from: notes, assignment, exam, slides, lab, tutorial, reading, reference.',
      },
      {
        role: 'user' as const,
        content: `Analyze this academic file and suggest appropriate tags:\n\nFile: ${fileName}\n\nContent preview: ${fileContent.substring(0, 2000)}...`,
      },
    ];

    const response = await this.chatCompletion(messages, {
      temperature: 0.2,
      maxTokens: 100,
    });

    const anyResponse = response as any;
    return anyResponse?.choices?.[0]?.message?.content || '';
  }

  // Unit-aware Q&A assistant
  async unitQA(question: string, context: string, unitName: string) {
    const messages = [
      {
        role: 'system' as const,
        content: `You are an AI tutor assistant for the unit "${unitName}". Use only the provided context to answer questions. If the context doesn't contain the answer, say "I don't have enough information from the course materials to answer that question." Keep answers relevant to academic study.`,
      },
      {
        role: 'user' as const,
        content: `Context: ${context}\n\nQuestion: ${question}`,
      },
    ];

    const response = await this.chatCompletion(messages, {
      temperature: 0.3,
      maxTokens: 500,
    });

    const anyResponse = response as any;
    return anyResponse?.choices?.[0]?.message?.content || 'Unable to answer question';
  }

  // Generate weekly digest
  async generateWeeklyDigest(discussions: string[], announcements: string[]) {
    const messages = [
      {
        role: 'system' as const,
        content: 'You are an AI assistant that creates weekly digests for academic units. Summarize key discussion topics, common questions, and important announcements in a structured format.',
      },
      {
        role: 'user' as const,
        content: `Create a weekly digest from this activity:\n\nDiscussions:\n${discussions.join('\n\n')}\n\nAnnouncements:\n${announcements.join('\n\n')}`,
      },
    ];

    const response = await this.chatCompletion(messages, {
      temperature: 0.4,
      maxTokens: 600,
    });

    const anyResponse = response as any;
    return anyResponse?.choices?.[0]?.message?.content || '';
  }
}

// Singleton instance
export const azureOpenAI = new AzureOpenAIClient();

// Export types
export type { AzureOpenAIConfig };
