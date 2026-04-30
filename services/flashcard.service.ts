import { Flashcard, FlashcardGenerationResult } from '@/types/flashcard.types';
import { queryAI } from '@/lib/services/ai-service';

export class FlashcardService {
  // Helper: strip non-printable characters
  private static stripNonPrintable = (text: string): string => {
    // Keep printable ASCII + tab + newline
    // eslint-disable-next-line no-control-regex
    return text.replace(/[^\x09\x0A\x0D\x20-\x7E]/g, " ").replace(/\s+/g, " ").trim();
  };

  // Helper: extract flashcards from plain text fallback
  private static extractFlashcardsFromText = (text: string): Flashcard[] => {
    const cards: Flashcard[] = [];
    const qaPattern = /(?:Q|Question):?\s*(.+?)(?:\n|\r)?\s*(?:A|Answer):?\s*(.+?)(?=\n\s*(?:Q|Question):|$)/gi;
    let match;
    while ((match = qaPattern.exec(text)) !== null)
      cards.push({ question: match[1].trim(), answer: match[2].trim() });
    return cards.slice(0, 15);
  };

  /**
   * Generate flashcards from extracted text
   */
  static async generateFlashcards(
    extractedText: string,
    fileName: string,
    unitName?: string,
    unitId?: string
  ): Promise<FlashcardGenerationResult> {
    try {
      // Sanitise before sending to AI
      const safeText = this.stripNonPrintable(extractedText).slice(0, 4000);

      if (safeText.length < 100) {
        return {
          success: false,
          cards: [],
          error: "The document doesn't contain enough readable text to generate flashcards. Try a different file.",
        };
      }

      const prompt =
  `You are an exam-focused flashcard generator.

Output ONLY a raw JSON array — no markdown, no code fences, no explanation, no preamble.
The array must follow this exact schema:
[{"question":"string","answer":"string"}]

Rules:
- Generate exactly 10 flashcards.
- Questions must be exam-style and vary in type:
  • Definitions (basic recall)
  • Conceptual understanding (why/how)
  • Application-based questions (simple scenarios)
  • Comparison/differences (e.g., X vs Y)
- Each question must be concise (≤ 20 words).
- Each answer must be concise (≤ 40 words).
- At least 4 questions MUST involve application, reasoning, or scenarios.
- Avoid repeating similar question patterns.
- Focus on high-yield concepts likely to appear in exams.

- Do NOT include any text before or after the JSON array.

PDF TEXT:
${safeText}`;

      const response = await queryAI(prompt, {
        unitName,
        unitId,
        conversationHistory: [],
        vaultContext: "",
        searchScope: ["pdfs"],
        query: prompt,
      });

      // Sanitise AI response too
      const safeResponse = this.stripNonPrintable(response ?? "").trim();
      console.log("[Flashcards] Sanitised response (first 300):", safeResponse.slice(0, 300));

      let cards: Flashcard[] = [];

      // Stage 1: extract from ```json ... ``` fence
      const fenceMatch = safeResponse.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (fenceMatch) {
        try {
          cards = JSON.parse(fenceMatch[1].trim());
        } catch {
          /* fall through */
        }
      }

      // Stage 2: find first [ ... ] in the raw response
      if (!Array.isArray(cards) || cards.length === 0) {
        const arrayMatch = safeResponse.match(/(\[[\s\S]*\])/);
        if (arrayMatch) {
          try {
            cards = JSON.parse(arrayMatch[1]);
          } catch {
            /* fall through */
          }
        }
      }

      // Stage 3: text Q&A pattern fallback
      if (!Array.isArray(cards) || cards.length === 0) {
        cards = this.extractFlashcardsFromText(safeResponse);
      }

      // Validate card shape
      cards = (cards ?? []).filter(
        (c) =>
          c &&
          typeof c.question === "string" &&
          c.question.trim().length > 0 &&
          typeof c.answer === "string" &&
          c.answer.trim().length > 0,
      );

      if (cards.length === 0) {
        return {
          success: false,
          cards: [],
          error: "The AI couldn't produce flashcards for this content. Try a different document, or paste the text directly into the chat.",
        };
      }

      return {
        success: true,
        cards,
        wordCount: safeText.split(/\s+/).filter(w => w.length > 0).length,
        characterCount: safeText.length,
      };
    } catch (error: any) {
      console.error("[Flashcards] generateFlashcards error:", error);
      return {
        success: false,
        cards: [],
        error: error?.message ?? "Failed to generate flashcards. Please try again.",
      };
    }
  }

  /**
   * Generate summary from extracted text
   */
  static async generateSummary(
    extractedText: string,
    fileName: string,
    unitName?: string,
    unitId?: string
  ): Promise<{ success: boolean; summary?: string; error?: string }> {
    try {
      const prompt = `Create a comprehensive summary of the following PDF content. Include:
1. Main topics and key points
2. Important concepts and definitions
3. Key takeaways
Structure with clear headings and bullet points.

PDF Content: ${extractedText.substring(0, 8000)}`;

      const response = await queryAI(prompt, {
        unitName, unitId, conversationHistory: [], vaultContext: "", searchScope: ["pdfs"], query: prompt,
      });

      return {
        success: true,
        summary: response,
      };
    } catch (error: any) {
      console.error("[Flashcards] generateSummary error:", error);
      return {
        success: false,
        error: error?.message ?? "Failed to generate summary. Please try again.",
      };
    }
  }
}
