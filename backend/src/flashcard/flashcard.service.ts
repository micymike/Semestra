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

    const prompt = `You are an AI that generates study flashcards from the content below. Base each flashcard strictly on the provided material — ignore filenames, titles, or metadata.

Generate exactly ${numQuestions} high-quality flashcards.

Rules:
- Generate exactly ${numQuestions} flashcards based on the content only
- Cover different aspects: definitions, comparisons, key facts
- Return ONLY a valid JSON array
- Format: [{"front": "Question?", "back": "Answer.", "difficulty": "easy|medium|hard"}]
- No preamble, no markdown, no code fences

Content:
${text.substring(0, 8000)}`;

    return this.callAIAndParse(prompt, numQuestions, 'text generation');
  }

  async generateFromFile(
    userId: string,
    file: Express.Multer.File,
    numQuestions: number,
  ): Promise<{ front: string; back: string; difficulty: string }[]> {
    await this.subscriptionManager.consumeAiCredit(userId, 'flashcards');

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

      const prompt = `You are an AI that creates study flashcards from educational content. Based on the extracted text below, generate exactly ${numQuestions} high-quality flashcards.

Rules:
- Generate exactly ${numQuestions} flashcards based on the content only
- Ignore filenames, headers, footers, page numbers — focus on educational material
- Cover different aspects: definitions, comparisons, key facts
- Return ONLY a valid JSON array. No preamble, no markdown, no code fences.
- Format: [{"front": "Question?", "back": "Answer.", "difficulty": "easy|medium|hard"}]
- Difficulty: "easy" for simple recall, "medium" for comprehension, "hard" for application

Content:
${extractedText.substring(0, 8000)}`;

      return this.callAIAndParse(prompt, numQuestions, 'file processing');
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

    return cards.slice(0, numQuestions).map((c: any) => ({
      front: c.front || c.question || 'Question',
      back: c.back || c.answer || 'Answer',
      difficulty: ['easy', 'medium', 'hard'].includes(c.difficulty) ? c.difficulty : 'medium',
    }));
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
