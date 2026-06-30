import { simpleFreeAI } from './simple-free-ai';

type IntentType =
  | 'deadline'
  | 'summarise'
  | 'explain'
  | 'encouragement'
  | 'quiz'
  | 'study_plan'
  | 'missed_content'
  | 'exam_tips'
  | 'vault_search'
  | 'general';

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
