// Free AI Providers Service - DeepSeek + Groq Priority Stack
// Replaces Azure OpenAI with cost-free alternatives

import { HfInference } from '@huggingface/inference';

// Provider configurations
const HF_API_KEY = process.env.HF_API_KEY || process.env.HUGGINGFACE_API_KEY;
const GROQ_API_KEY = process.env.GROQ_API_KEY;

// Initialize HuggingFace client for DeepSeek
const hfClient = new HfInference(HF_API_KEY);

// Provider priority based on intent
type IntentType = 
  | 'deadline' | 'summarise' | 'explain' | 'encouragement' 
  | 'quiz' | 'study_plan' | 'missed_content' | 'exam_tips' 
  | 'vault_search' | 'general';

interface ProviderConfig {
  name: string;
  model: string;
  provider: 'huggingface' | 'groq';
  maxTokens: number;
  temperature: number;
  strengths: IntentType[];
}

const PROVIDER_CONFIGS: ProviderConfig[] = [
  {
    name: 'DeepSeek-R1',
    model: 'deepseek-ai/DeepSeek-R1',
    provider: 'huggingface',
    maxTokens: 2000,
    temperature: 0.7,
    strengths: ['encouragement', 'study_plan', 'explain', 'exam_tips', 'general']
  },
  {
    name: 'Groq-Llama-3.3-70B',
    model: 'llama-3.3-70b-versatile',
    provider: 'groq',
    maxTokens: 1500,
    temperature: 0.6,
    strengths: ['deadline', 'summarise', 'quiz', 'missed_content', 'vault_search']
  }
];

// Rate limiting and retry logic
class RateLimiter {
  private requests = new Map<string, number[]>();
  
  canMakeRequest(provider: string, limit: number, windowMs: number = 60000): boolean {
    const now = Date.now();
    const requests = this.requests.get(provider) || [];
    
    // Remove old requests outside window
    const validRequests = requests.filter(time => now - time < windowMs);
    
    if (validRequests.length < limit) {
      validRequests.push(now);
      this.requests.set(provider, validRequests);
      return true;
    }
    
    return false;
  }
}

const rateLimiter = new RateLimiter();

// Main provider class
export class FreeAIProviders {
  private getProviderForIntent(intent: IntentType): ProviderConfig {
    // Find primary provider for this intent
    const primary = PROVIDER_CONFIGS.find(config => 
      config.strengths.includes(intent)
    );
    
    // Fallback to first provider if no match
    return primary || PROVIDER_CONFIGS[0];
  }

  private async callHuggingFace(
    messages: Array<{ role: string; content: string }>,
    config: ProviderConfig
  ): Promise<any> {
    try {
      // Use the specific model endpoint instead of auto-router
      const response = await hfClient.chatCompletion({
        model: config.model,
        messages,
        max_tokens: config.maxTokens,
        temperature: config.temperature,
      });

      return {
        choices: [{
          message: {
            content: response.choices[0]?.message?.content || 'I apologize, but I couldn\'t generate a response.'
          }
        }],
        usage: {
          prompt_tokens: response.usage?.prompt_tokens || 0,
          completion_tokens: response.usage?.completion_tokens || 0,
          total_tokens: response.usage?.total_tokens || 0
        }
      };
    } catch (error) {
      console.error(`[HuggingFace] ${config.name} error:`, error);
      throw error;
    }
  }

  private async callGroq(
    messages: Array<{ role: string; content: string }>,
    config: ProviderConfig
  ): Promise<any> {
    try {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${GROQ_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: config.model,
          messages,
          max_tokens: config.maxTokens,
          temperature: config.temperature,
        }),
      });

      if (!response.ok) {
        throw new Error(`Groq API error: ${response.status} ${response.statusText}`);
      }

      return await response.json();
    } catch (error) {
      console.error(`[Groq] ${config.name} error:`, error);
      throw error;
    }
  }

  async chatCompletion(
    messages: Array<{ role: string; content: string }>,
    intent: IntentType = 'general',
    options?: {
      temperature?: number;
      maxTokens?: number;
    }
  ): Promise<any> {
    const config = this.getProviderForIntent(intent);
    
    // Override with options if provided
    const finalConfig = {
      ...config,
      temperature: options?.temperature ?? config.temperature,
      maxTokens: options?.maxTokens ?? config.maxTokens,
    };

    console.log(`[FreeAI] Using ${config.name} for ${intent} intent`);

    // Try primary provider first
    try {
      if (config.provider === 'huggingface') {
        // Rate limit: 30 requests/minute for HF
        if (rateLimiter.canMakeRequest('huggingface', 30)) {
          return await this.callHuggingFace(messages, finalConfig);
        }
      } else if (config.provider === 'groq') {
        // Rate limit: 30 requests/minute for Groq
        if (rateLimiter.canMakeRequest('groq', 30)) {
          return await this.callGroq(messages, finalConfig);
        }
      }
    } catch (error) {
      console.warn(`[FreeAI] Primary provider ${config.name} failed:`, error);
    }

    // Fallback to secondary provider
    const fallbackConfig = PROVIDER_CONFIGS.find(c => c.name !== config.name);
    if (fallbackConfig) {
      console.log(`[FreeAI] Falling back to ${fallbackConfig.name}`);
      
      try {
        if (fallbackConfig.provider === 'huggingface') {
          return await this.callHuggingFace(messages, fallbackConfig);
        } else if (fallbackConfig.provider === 'groq') {
          return await this.callGroq(messages, fallbackConfig);
        }
      } catch (fallbackError) {
        console.error(`[FreeAI] Fallback provider ${fallbackConfig.name} also failed:`, fallbackError);
      }
    }

    // All providers failed
    throw new Error('All AI providers are currently unavailable. Please try again in a moment.');
  }

  // Health check for providers
  async healthCheck(): Promise<{ provider: string; status: 'healthy' | 'unhealthy'; latency?: number }[]> {
    const results = [];
    
    for (const config of PROVIDER_CONFIGS) {
      const startTime = Date.now();
      
      try {
        const testMessage = [{ role: 'user', content: 'Hello' }];
        
        if (config.provider === 'huggingface') {
          await this.callHuggingFace(testMessage, config);
        } else if (config.provider === 'groq') {
          await this.callGroq(testMessage, config);
        }
        
        results.push({
          provider: config.name,
          status: 'healthy' as const,
          latency: Date.now() - startTime
        });
      } catch (error) {
        results.push({
          provider: config.name,
          status: 'unhealthy' as const
        });
      }
    }
    
    return results;
  }

  // Get provider stats
  getProviderStats() {
    return {
      providers: PROVIDER_CONFIGS.map(config => ({
        name: config.name,
        model: config.model,
        provider: config.provider,
        strengths: config.strengths,
      })),
      rateLimits: {
        huggingface: '30 requests/minute',
        groq: '30 requests/minute'
      }
    };
  }
}

// Export singleton instance
export const freeAIProviders = new FreeAIProviders();

// Export types
export type { IntentType, ProviderConfig };

