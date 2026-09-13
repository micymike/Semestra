import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import axios from 'axios';
import { TextExtractionService } from '../file-extraction/text-extraction.service';
import { selectStudyDenseContent } from '../common/study-content';

@Injectable()
export class FlashcardService {
  private readonly logger = new Logger(FlashcardService.name);
  private supabase: SupabaseClient;

  constructor(
    private configService: ConfigService,
    private textExtraction: TextExtractionService,
  ) {
    const supabaseUrl = this.configService.get<string>('SUPABASE_URL');
    const supabaseKey = this.configService.get<string>('SUPABASE_SERVICE_ROLE_KEY');
    this.supabase = createClient(supabaseUrl, supabaseKey);
  }

  async getUserIdFromAuth(authHeader: string): Promise<string> {
    if (!authHeader) throw new Error('No authorization header');
    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error } = await this.supabase.auth.getUser(token);
    if (error || !user) throw new Error('Invalid auth token');
    return user.id;
  }

  async generateFlashcards(
    userId: string,
    text: string,
    numQuestions: number,
    title: string,
  ): Promise<{ front: string; back: string; difficulty: string }[]> {
    const requestedCount = Math.min(Math.max(Math.floor(numQuestions || 10), 5), 80);

    const prompt = this.buildExamReadyFlashcardPrompt(text, requestedCount);

    return this.callAIAndParse(prompt, requestedCount, 'text generation');
  }

  async generateFromFile(
    userId: string,
    file: Express.Multer.File,
    numQuestions: number,
  ): Promise<{ front: string; back: string; difficulty: string }[]> {
    const requestedCount = Math.min(Math.max(Math.floor(numQuestions || 10), 5), 80);

    // Save file temporarily to extract text. Must live inside the extraction
    // service's allowed root (UPLOAD_ROOT) or its path guard rejects it.
    const fs = require('fs');
    const path = require('path');

    const tempDir = path.resolve(process.env.UPLOAD_ROOT || '/tmp/uploads');
    if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });
    const ext = file.originalname?.endsWith('.docx') ? '.docx' : '.pdf';
    const filePath = path.join(tempDir, `flashcard_${Date.now()}_${userId.slice(0, 8)}${ext}`);
    fs.writeFileSync(filePath, file.buffer);

    try {
      const mimeType = file.mimetype || 'application/pdf';
      const extractedText = await this.textExtraction.extractTextFromFile(filePath, mimeType);

      if (!extractedText || extractedText.trim().length < 50) {
        throw new Error('Could not extract enough text from the file');
      }

      const prompt = this.buildExamReadyFlashcardPrompt(extractedText, requestedCount);

      return this.callAIAndParse(prompt, requestedCount, 'file processing');
    } finally {
      // Clean up temp file
      try { fs.rmSync(filePath, { force: true }); } catch {}
    }
  }

  private async callAIAndParse(
    prompt: string,
    numQuestions: number,
    context: string,
  ): Promise<{ front: string; back: string; difficulty: string }[]> {
    const MAX_RETRIES = 2;
    let lastError: Error | null = null;

    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      try {
        const response = await this.callAzure(prompt);
        return this.parseCards(response, numQuestions);
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        this.logger.warn(
          `Azure ${context} attempt ${attempt + 1}/${MAX_RETRIES + 1} failed: ${lastError.message}`,
        );
        if (attempt < MAX_RETRIES) {
          // Brief delay before retry
          await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
        }
      }
    }

    this.logger.error(`Azure ${context} failed after ${MAX_RETRIES + 1} attempts:`, lastError);
    throw new Error('Failed to generate flashcards after multiple attempts');
  }

  private buildExamReadyFlashcardPrompt(content: string, numQuestions: number): string {
    const safeText = selectStudyDenseContent(content);

    return `You are a senior university lecturer, examiner, and instructional designer.

Your task is to create high-quality exam revision flashcards from lecture notes.

Your goal is NOT to summarize the notes.

Your goal is to identify concepts most likely to appear in university CATs and final examinations.

Generate exactly ${numQuestions} flashcards.

Output ONLY a valid raw JSON array.

Do NOT output markdown.
Do NOT output code fences.
Do NOT output explanations.

Schema:

[
  {
    "question":"string",
    "answer":"string"
  }
]

Flashcard Rules:

1. Extract ONLY important examinable concepts.

2. Prioritize:
- Frequently tested concepts
- Definitions
- Principles
- Laws
- Processes
- Algorithms
- Formulas
- Classifications
- Comparisons
- Advantages/Disadvantages
- Causes/Effects
- Applications

3. Use Bloom's Taxonomy distribution:

20% Remember
30% Understand
30% Apply
20% Analyze

4. Include a variety of flashcards:

- Definitions
- Explain why...
- Explain how...
- What happens if...
- Compare...
- Differentiate...
- Give one application...
- Why is ... important?
- Which principle applies...
- Scenario-based questions

5. At least 40% of flashcards must require reasoning instead of simple memorization.

6. Avoid duplicate concepts.

7. Avoid asking about trivial facts.

8. Ignore:
- References
- Table of contents
- Headers
- Footers
- Page numbers
- Copyright text
- Lecturer names
- University names
- Repeated text

9. Questions:
- Maximum 20 words.
- Clear.
- Exam-focused.

10. Answers:

Maximum 45 words.

Must be complete enough that a student understands the concept without reading the original notes.

11. If formulas exist:

Include conceptual understanding instead of only memorization.

Example:

Bad:
"What is Newton's Second Law?"

Better:
"Why does doubling force increase acceleration?"

12. If diagrams are described:

Generate conceptual flashcards about what the diagram demonstrates.

13. Make every flashcard useful for passing a university examination.

Return ONLY the JSON array.

Lecture Notes:

${safeText}`;
  }

  private parseCards(
    aiResponse: string,
    numQuestions: number,
  ): { front: string; back: string; difficulty: string }[] {
    // Strip markdown code fences the AI sometimes wraps around JSON
    let cleaned = aiResponse
      .replace(/```json\s*/gi, '')
      .replace(/```\s*/g, '')
      .trim();

    // Extract JSON array using bracket-depth counting (not regex)
    const jsonStr = this.extractJsonArray(cleaned);
    if (!jsonStr) {
      throw new Error('AI response did not contain a valid JSON array');
    }

    // Fix common JSON issues from AI output
    const sanitized = jsonStr
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')  // control chars
      .replace(/,\s*([\]}])/g, '$1');                     // trailing commas

    const cards = JSON.parse(sanitized);
    if (!Array.isArray(cards) || cards.length === 0) {
      throw new Error('AI returned invalid cards array');
    }

    const normalized = cards
      .slice(0, numQuestions * 2)
      .map((c: any) => ({
        front: c.question || c.front || 'Question',
        back: c.answer || c.back || 'Answer',
        difficulty: ['easy', 'medium', 'hard'].includes(c.difficulty) ? c.difficulty : 'medium',
      }))
      .filter((card) => this.isExamUsefulCard(card.front, card.back));

    if (normalized.length === 0) {
      throw new Error('AI returned only low-value flashcards');
    }

    return normalized.slice(0, numQuestions);
  }

  /** Find the outermost JSON array in text using bracket-depth counting. */
  private extractJsonArray(text: string): string | null {
    const start = text.indexOf('[');
    if (start === -1) return null;

    let depth = 0;
    let inString = false;
    let escape = false;

    for (let i = start; i < text.length; i++) {
      const ch = text[i];

      if (escape) {
        escape = false;
        continue;
      }

      if (ch === '\\' && inString) {
        escape = true;
        continue;
      }

      if (ch === '"') {
        inString = !inString;
        continue;
      }

      if (inString) continue;

      if (ch === '[') depth++;
      else if (ch === ']') {
        depth--;
        if (depth === 0) {
          return text.substring(start, i + 1);
        }
      }
    }

    // Incomplete JSON (truncated response) — return what we have and try to parse
    return text.substring(start);
  }

  private isExamUsefulCard(front: string, back: string): boolean {
    const text = `${front} ${back}`.toLowerCase();
    const metaPattern = /\b(purpose of|section \d|section [a-z]|\bpage\b|document\b|paragraph\b|heading\b|filename\b|file name\b|what is discussed|main idea of this section|according to the document)\b/;
    if (metaPattern.test(text)) return false;

    return front.trim().length >= 12 && back.trim().length >= 8;
  }

  private async callAzure(prompt: string): Promise<string> {
    const apiKey = this.configService.get<string>('AZURE_API_KEY') || this.configService.get<string>('EXPO_PUBLIC_AZURE_API_KEY');
    const baseUrl = this.configService.get<string>('AZURE_BASE_URL') || this.configService.get<string>('EXPO_PUBLIC_AZURE_BASE_URL');
    const deployment = this.configService.get<string>('AZURE_DEPLOYMENT_NAME') || this.configService.get<string>('EXPO_PUBLIC_AZURE_DEPLOYMENT_NAME');
    if (!apiKey || !baseUrl || !deployment) throw new Error('Azure OpenAI configuration is incomplete');

    try {
      const response = await axios.post(
        `${baseUrl.replace(/\/$/, '')}/chat/completions`,
        {
          model: deployment,
          messages: [
            { role: 'system', content: 'You are a helpful AI assistant that generates study flashcards.' },
            { role: 'user', content: prompt },
          ],
          temperature: 0.4,
          max_tokens: 8192,
        },
        {
          headers: { 'api-key': apiKey, 'Content-Type': 'application/json' },
        },
      );

      return response.data.choices[0].message.content.trim();
    } catch (error) {
      this.logger.error('Azure API call failed', error);
      throw new Error('Azure AI service unavailable');
    }
  }

  async saveFlashcard(
    userId: string,
    data: { front: string; back: string; difficulty?: string; tags?: string[]; deckId?: string; sourceNoteId?: string },
  ) {
    const { data: result, error } = await this.supabase
      .from('student_flashcards')
      .insert({
        user_id: userId,
        front: data.front,
        back: data.back,
        difficulty: data.difficulty || 'medium',
        tags: data.tags || [],
        deck_id: data.deckId || null,
        source_note_id: data.sourceNoteId || null,
      })
      .select('*')
      .single();

    if (error) throw error;
    return result;
  }

  async getFlashcards(userId: string) {
    const { data, error } = await this.supabase
      .from('student_flashcards')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });

    if (error) throw error;
    return data || [];
  }

  async deleteFlashcard(id: string, userId: string) {
    const { error } = await this.supabase
      .from('student_flashcards')
      .delete()
      .eq('id', id)
      .eq('user_id', userId);

    if (error) throw error;
  }

  async saveScore(
    userId: string,
    data: { score: number; bonus?: number; numQuestions: number; correctCount?: number; deckId?: string },
  ) {
    const { data: result, error } = await this.supabase
      .from('flashcard_scores')
      .insert({
        user_id: userId,
        score: data.score,
        bonus: data.bonus || 0,
        num_questions: data.numQuestions,
        correct_count: data.correctCount || 0,
        deck_id: data.deckId || null,
      })
      .select('*')
      .single();

    if (error) throw error;
    return result;
  }

  async getScores(userId: string) {
    const { data, error } = await this.supabase
      .from('flashcard_scores')
      .select('*')
      .eq('user_id', userId)
      .order('timestamp', { ascending: false })
      .limit(50);

    if (error) throw error;
    return data || [];
  }
}
