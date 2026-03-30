// Simple Free AI Service - Working DeepSeek + Groq Implementation
// Uses the exact approach that works in our tests

import { HfInference } from '@huggingface/inference';

// API Keys
const HF_API_KEY = process.env.HF_API_KEY || process.env.HUGGINGFACE_API_KEY || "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";
const GROQ_API_KEY = process.env.GROQ_API_KEY;

// Initialize HuggingFace client
const hfClient = new HfInference(HF_API_KEY);

// Intent types (matching your existing system)
type IntentType = 
  | 'deadline' | 'summarise' | 'explain' | 'encouragement' 
  | 'quiz' | 'study_plan' | 'missed_content' | 'exam_tips' 
  | 'vault_search' | 'general';

// Simple provider class that actually works
export class SimpleFreeAI {
  
  async callDeepSeek(messages: Array<{ role: string; content: string }>, options: any = {}) {
    try {
      const response = await hfClient.chatCompletion({
        model: "deepseek-ai/DeepSeek-R1",
        messages,
        max_tokens: options.maxTokens || 1000,
        temperature: options.temperature || 0.7,
      });

      return {
        choices: [{
          message: {
            content: response.choices[0]?.message?.content || 'I apologize, but I couldn\'t generate a response.'
          }
        }],
        usage: response.usage || {
          prompt_tokens: 0,
          completion_tokens: 0,
          total_tokens: 0
        }
      };
    } catch (error) {
      console.error('[DeepSeek] Error:', error);
      throw error;
    }
  }

  async callGroq(messages: Array<{ role: string; content: string }>, options: any = {}) {
    if (!GROQ_API_KEY) {
      throw new Error('Groq API key not configured');
    }

    try {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${GROQ_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          messages,
          max_tokens: options.maxTokens || 1500,
          temperature: options.temperature || 0.6,
        }),
      });

      if (!response.ok) {
        throw new Error(`Groq API error: ${response.status} ${response.statusText}`);
      }

      return await response.json();
    } catch (error) {
      console.error('[Groq] Error:', error);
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
    console.log(`[SimpleFreeAI] Processing ${intent} intent`);

    // Try DeepSeek first (it's working)
    try {
      console.log('[SimpleFreeAI] Using DeepSeek-R1');
      return await this.callDeepSeek(messages, options);
    } catch (error) {
      console.warn('[SimpleFreeAI] DeepSeek failed, trying Groq:', error);
      
      // Fallback to Groq if available
      try {
        console.log('[SimpleFreeAI] Falling back to Groq');
        return await this.callGroq(messages, options);
      } catch (groqError) {
        console.error('[SimpleFreeAI] Groq also failed:', groqError);
        throw new Error('All AI providers are currently unavailable');
      }
    }
  }

  // Health check
  async healthCheck() {
    const results = [];
    
    // Test DeepSeek
    try {
      const testMessage = [{ role: 'user', content: 'Hello' }];
      await this.callDeepSeek(testMessage);
      results.push({ provider: 'DeepSeek-R1', status: 'healthy' as const });
    } catch (error) {
      results.push({ provider: 'DeepSeek-R1', status: 'unhealthy' as const });
    }
    
    // Test Groq
    try {
      const testMessage = [{ role: 'user', content: 'Hello' }];
      await this.callGroq(testMessage);
      results.push({ provider: 'Groq-Llama-3.3-70B', status: 'healthy' as const });
    } catch (error) {
      results.push({ provider: 'Groq-Llama-3.3-70B', status: 'unhealthy' as const });
    }
    
    return results;
  }
}

// Export singleton and types
export const simpleFreeAI = new SimpleFreeAI();
export type { IntentType };

