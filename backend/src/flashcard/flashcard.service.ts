import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import axios from 'axios';
import { TextExtractionService } from '../file-extraction/text-extraction.service';
import { SubscriptionManagerService } from '../subscriptions/subscription-manager.service';

@Injectable()
export class FlashcardService {
  private readonly logger = new Logger(FlashcardService.name);
  private supabase: SupabaseClient;

  constructor(
    private configService: ConfigService,
    private textExtraction: TextExtractionService,
    private subscriptionManager: SubscriptionManagerService,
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
    await this.subscriptionManager.consumeAiCredit(userId, 'flashcards');
    const requestedCount = await this.resolveAllowedFlashcardCount(userId, numQuestions);

    const prompt = this.buildExamReadyFlashcardPrompt(text, requestedCount);

    return this.callAIAndParse(prompt, requestedCount, 'text generation');
  }

  async generateFromFile(
    userId: string,
    file: Express.Multer.File,
    numQuestions: number,
  ): Promise<{ front: string; back: string; difficulty: string }[]> {
    await this.subscriptionManager.consumeAiCredit(userId, 'flashcards');
    const requestedCount = await this.resolveAllowedFlashcardCount(userId, numQuestions);

    // Save file temporarily to extract text
    const fs = require('fs');
    const path = require('path');
    const os = require('os');

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flashcard-'));
    const ext = file.originalname?.endsWith('.docx') ? '.docx' : '.pdf';
    const filePath = path.join(tempDir, `upload${ext}`);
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
      try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch {}
    }
  }

  private async callAIAndParse(
    prompt: string,
    numQuestions: number,
    context: string,
  ): Promise<{ front: string; back: string; difficulty: string }[]> {
    // Try OpenRouter free tier first, then fallback to Groq
    try {
      const response = await this.callOpenRouter(prompt);
      return this.parseCards(response, numQuestions);
    } catch (openRouterError) {
      this.logger.warn(`OpenRouter ${context} failed, falling back to Groq:`, openRouterError);
      try {
        const response = await this.callGroqAI(prompt);
        return this.parseCards(response, numQuestions);
      } catch (groqError) {
        this.logger.error(`Groq ${context} also failed:`, groqError);
        throw new Error(`Failed to generate flashcards: AI services unavailable`);
      }
    }
  }

  private async resolveAllowedFlashcardCount(userId: string, requestedCount: number): Promise<number> {
    const currentPlan = await this.subscriptionManager.getCurrentPlan(userId);
    const planId = currentPlan.plan_id;
    const maxByPlan: Record<string, number> = {
      free: 10,
      pro: 40,
      premium: 80,
    };
    const max = maxByPlan[planId] || maxByPlan.free;
    const normalizedRequest = Number.isFinite(Number(requestedCount)) ? Number(requestedCount) : 10;
    return Math.min(Math.max(Math.floor(normalizedRequest), 5), max);
  }

  private buildExamReadyFlashcardPrompt(content: string, numQuestions: number): string {
    const safeText = this.selectStudyDenseContent(content);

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

  private selectStudyDenseContent(content: string): string {
    const cleaned = content
      .replace(/\r/g, '\n')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    if (cleaned.length <= 12000) return cleaned;

    const lines = cleaned.split('\n').map((line) => line.trim()).filter(Boolean);
    const scoredLines = lines
      .map((line, index) => ({
        line,
        index,
        score:
          (/[=+\-*/^√∑∫≈≤≥<>]/.test(line) ? 5 : 0) +
          (/\b(formula|theorem|solve|calculate|derive|proof|example|question|answer|method|steps?|equation|function|matrix|probability|variance|mean|limit|differentiat|integrat)\b/i.test(line) ? 4 : 0) +
          (/\d/.test(line) ? 2 : 0) +
          (line.length > 25 && line.length < 220 ? 1 : 0),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 90)
      .sort((a, b) => a.index - b.index)
      .map((item) => item.line)
      .join('\n');

    const intro = cleaned.substring(0, 2500);
    return `${intro}\n\n--- HIGH-VALUE EXTRACTS ---\n${scoredLines}`.substring(0, 12000);
  }

  private parseCards(
    aiResponse: string,
    numQuestions: number,
  ): { front: string; back: string; difficulty: string }[] {
    const match = aiResponse.match(/\[[\s\S]*?\]/);
    if (!match) throw new Error('AI response did not contain a valid JSON array');

    const cards = JSON.parse(match[0]);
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

  private isExamUsefulCard(front: string, back: string): boolean {
    const text = `${front} ${back}`.toLowerCase();
    const metaPattern = /\b(purpose of|section \d|section [a-z]|\bpage\b|document\b|paragraph\b|heading\b|filename\b|file name\b|what is discussed|main idea of this section|according to the document)\b/;
    if (metaPattern.test(text)) return false;

    return front.trim().length >= 12 && back.trim().length >= 8;
  }

  private async callOpenRouter(prompt: string): Promise<string> {
    const apiKey = this.configService.get<string>('OPENROUTER_API_KEY');
    if (!apiKey) throw new Error('OPENROUTER_API_KEY not configured');

    try {
      const response = await axios.post(
        'https://openrouter.ai/api/v1/chat/completions',
        {
          model: 'openrouter/free',
          messages: [
            { role: 'system', content: 'You are a helpful AI assistant that generates study flashcards.' },
            { role: 'user', content: prompt },
          ],
          temperature: 0.4,
          max_tokens: 4096,
        },
        {
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            'HTTP-Referer': 'https://semestra.app',
            'X-Title': 'Semestra',
          },
        },
      );

      return response.data.choices[0].message.content.trim();
    } catch (error) {
      this.logger.error('OpenRouter API call failed', error);
      throw new Error('OpenRouter AI service unavailable');
    }
  }

  private async callGroqAI(prompt: string): Promise<string> {
    const apiKey = this.configService.get<string>('GROQ_API_KEY');
    if (!apiKey) throw new Error('GROQ_API_KEY not configured');

    try {
      const response = await axios.post(
        'https://api.groq.com/openai/v1/chat/completions',
        {
          model: 'llama-3.3-70b-versatile',
          messages: [
            { role: 'system', content: 'You are a helpful AI assistant that generates study flashcards.' },
            { role: 'user', content: prompt },
          ],
          temperature: 0.4,
          max_tokens: 4096,
        },
        {
          headers: {
            'Authorization': `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
        },
      );

      return response.data.choices[0].message.content.trim();
    } catch (error) {
      this.logger.error('Groq API call failed', error);
      throw new Error('Groq AI service unavailable');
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
