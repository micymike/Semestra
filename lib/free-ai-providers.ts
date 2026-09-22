import { simpleFreeAI, IntentType } from './simple-free-ai';

export class FreeAIProviders {
  async chatCompletion(
    messages: Array<{ role: string; content: string }>,
    intent: IntentType = 'general',
    options?: { temperature?: number; maxTokens?: number },
  ) {
    return simpleFreeAI.chatCompletion(messages, intent, options);
  }

  async healthCheck() {
    return simpleFreeAI.healthCheck();
  }
}

export const freeAI = new FreeAIProviders();
