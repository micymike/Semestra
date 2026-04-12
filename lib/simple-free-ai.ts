// Simple Free AI Service - Multi-Model Fallback
import { HfInference } from "@huggingface/inference";

// API Keys
const HF_API_KEY =
  process.env.HF_API_KEY ||
  process.env.HUGGINGFACE_API_KEY ||
  process.env.HF_TOKEN ||
  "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";
const GROQ_API_KEY = process.env.EXPO_PUBLIC_GROQ_API_KEY || process.env.GROQ_API_KEY;

// Initialize HuggingFace client
const hfClient = new HfInference(HF_API_KEY);

// Intent types
type IntentType =
  | "deadline"
  | "summarise"
  | "explain"
  | "encouragement"
  | "quiz"
  | "study_plan"
  | "missed_content"
  | "exam_tips"
  | "vault_search"
  | "general";

// Simple provider class
export class SimpleFreeAI {
  async callHFModel(
    model: string,
    messages: Array<{ role: string; content: string }>,
    options: any = {},
  ) {
    try {
      // Validate and clean messages
      const validMessages = messages
        .filter(m => m && m.role && m.content && m.content.trim().length > 0)
        .map(m => ({
          role: m.role === 'system' ? 'user' : m.role,
          content: m.content.substring(0, 2500),
        }));

      if (validMessages.length === 0) {
        throw new Error("No valid messages to send");
      }

      console.log(`[HF-${model}] Calling with ${validMessages.length} messages`);

      const response = await hfClient.chatCompletion({
        model: model,
        messages: validMessages,
        max_tokens: Math.min(options.maxTokens || 600, 4096),
        temperature: Math.max(0, Math.min(options.temperature || 0.7, 2)),
      });

      const text = response.choices?.[0]?.message?.content?.trim();

      if (!text || text.length === 0) {
        console.warn(`[HF-${model}] Empty response`);
        throw new Error(`${model} returned empty response`);
      }

      // Check for failure messages
      if (/couldn'?t generate a response/i.test(text) || /I apologize, but I couldn't generate a response/i.test(text)) {
        console.warn(`[HF-${model}] Received failure message`);
        throw new Error(`${model} returned failure message`);
      }

      console.log(`[HF-${model}] Success (${text.length} chars)`);

      return {
        choices: [
          {
            message: {
              content: text,
            },
          },
        ],
        usage: response.usage || {
          prompt_tokens: 0,
          completion_tokens: 0,
          total_tokens: 0,
        },
      };
    } catch (error) {
      console.error(`[HF-${model}] Error:`, error instanceof Error ? error.message : error);
      throw error;
    }
  }

  async callGroq(
    messages: Array<{ role: string; content: string }>,
    options: any = {},
  ) {
    if (!GROQ_API_KEY) {
      throw new Error("Groq API key not configured");
    }

    try {
      // Validate and clean messages
      const validMessages = messages
        .filter(m => m && m.role && m.content && m.content.trim().length > 0)
        .map(m => ({
          role: m.role,
          content: m.content.substring(0, 2500),
        }));

      if (validMessages.length === 0) {
        throw new Error("No valid messages to send");
      }

      console.log(`[Groq] Calling with ${validMessages.length} messages`);

      const response = await fetch(
        "https://api.groq.com/openai/v1/chat/completions",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${GROQ_API_KEY}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            model: "llama-3.3-70b-versatile",
            messages: validMessages,
        max_tokens: Math.min(options.maxTokens || 600, 4096),
            temperature: Math.max(0, Math.min(options.temperature || 0.6, 2)),
          }),
        }
      );

      if (!response.ok) {
        const errorText = await response.text();
        console.error(`[Groq] HTTP ${response.status}`);
        throw new Error(`Groq API error: ${response.status}`);
      }

      const data = await response.json() as any;
      const text = data.choices?.[0]?.message?.content?.trim();

      if (!text) {
        throw new Error("Groq returned empty response");
      }

      console.log(`[Groq] Success (${text.length} chars)`);
      return data;
    } catch (error) {
      console.error("[Groq] Error:", error instanceof Error ? error.message : error);
      throw error;
    }
  }

  async chatCompletion(
    messages: Array<{ role: string; content: string }>,
    intent: IntentType = "general",
    options?: {
      temperature?: number;
      maxTokens?: number;
    },
  ): Promise<any> {
    console.log(`[SimpleFreeAI] Processing ${intent} intent`);

    // Try Groq first as it's more reliable
    if (GROQ_API_KEY) {
      try {
        console.log("[SimpleFreeAI] Trying Groq Llama");
        return await this.callGroq(messages, options);
      } catch (error) {
        console.warn("[SimpleFreeAI] Groq failed:", error instanceof Error ? error.message : error);
      }
    }

    // Fallback to HuggingFace models
    const models = [
      "deepseek-ai/DeepSeek-R1",
      "mistralai/Mistral-7B-Instruct-v0.3",
      "meta-llama/Llama-2-7b-chat-hf",
    ];

    for (const model of models) {
      try {
        console.log(`[SimpleFreeAI] Trying ${model}`);
        return await this.callHFModel(model, messages, options);
      } catch (error) {
        console.warn(`[SimpleFreeAI] ${model} failed:`, error instanceof Error ? error.message : error);
        continue;
      }
    }

    throw new Error("All AI providers failed");
  }

  async healthCheck() {
    const results = [];
    const testMessage = [{ role: "user", content: "Say hello" }];

    // Test models
    for (const model of ["deepseek-ai/DeepSeek-R1", "mistralai/Mistral-7B-Instruct-v0.3"]) {
      try {
        await this.callHFModel(model, testMessage);
        results.push({ provider: model, status: "healthy" as const });
      } catch (error) {
        results.push({ provider: model, status: "unhealthy" as const });
      }
    }

    // Test Groq
    if (GROQ_API_KEY) {
      try {
        await this.callGroq(testMessage);
        results.push({
          provider: "Groq-Llama-3.3-70B",
          status: "healthy" as const,
        });
      } catch (error) {
        results.push({
          provider: "Groq-Llama-3.3-70B",
          status: "unhealthy" as const,
        });
      }
    }

    return results;
  }
}

// Export singleton and types
export const simpleFreeAI = new SimpleFreeAI();
export type { IntentType };
