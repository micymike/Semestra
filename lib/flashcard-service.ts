import { storage } from './storage';
import { FlashcardApi } from '@/api/flashcard-api';

export type CardType = 'basic' | 'cloze' | 'mcq' | 'type';
export type ReviewRating = 0 | 1 | 2 | 3; // Again, Hard, Good, Easy

export interface Flashcard {
  id: string;
  front: string;
  back: string;
  cardType: CardType;
  options?: string[]; // for MCQ
  correctIndex?: number; // for MCQ
  clozeText?: string; // for cloze — text with {{c1::answer}} markers
  difficulty: 'easy' | 'medium' | 'hard';
  lastReviewed?: string;
  nextReview?: string;
  reviewCount: number;
  correctCount: number;
  ease: number; // SM-2 ease factor (starts at 2.5, min 1.3)
  interval: number; // SM-2 interval in days
  repetitions: number; // SM-2 consecutive correct count
  createdAt: string;
  tags: string[];
  noteId?: string;
}

export interface FlashcardDeck {
  id: string;
  name: string;
  description: string;
  cards: Flashcard[];
  createdAt: string;
  lastStudied?: string;
  totalReviews: number;
  averageScore: number;
}

export interface StudySession {
  id: string;
  deckId: string;
  startTime: string;
  endTime?: string;
  cardsStudied: number;
  correctAnswers: number;
  score: number;
}

const LOCAL_DECKS_KEY = '@semestra_flashcard_decks';
const LOCAL_SESSIONS_KEY = '@semestra_study_sessions';
const LOCAL_DAILY_TRACKING_KEY = '@semestra_flashcard_daily';

export const FlashcardService = {
  /**
   * SM-2 Spaced Repetition Algorithm
   * rating: 0=Again, 1=Hard, 2=Good, 3=Easy
   * Returns { interval (days), ease, repetitions, nextReview (ISO date) }
   */
  sm2(card: Pick<Flashcard, 'ease' | 'interval' | 'repetitions'>, rating: ReviewRating): {
    interval: number;
    ease: number;
    repetitions: number;
    nextReview: string;
  } {
    let { ease, interval, repetitions } = card;
    ease = ease || 2.5;
    interval = interval || 0;
    repetitions = repetitions || 0;

    if (rating === 0) {
      repetitions = 0;
      interval = 1;
    } else {
      if (rating === 1) {
        ease = Math.max(1.3, ease - 0.15);
        interval = Math.max(1, Math.round(interval * 1.2));
      } else if (rating === 2) {
        if (repetitions === 0) interval = 1;
        else if (repetitions === 1) interval = 6;
        else interval = Math.round(interval * ease);
        ease = Math.max(1.3, ease);
      } else {
        if (repetitions === 0) interval = 4;
        else if (repetitions === 1) interval = 10;
        else interval = Math.round(interval * ease * 1.3);
        ease = Math.max(1.3, ease + 0.15);
      }
      repetitions += 1;
    }

    const next = new Date();
    next.setDate(next.getDate() + interval);
    return { interval, ease: Math.round(ease * 100) / 100, repetitions, nextReview: next.toISOString() };
  },

  async getDecks(): Promise<FlashcardDeck[]> {
    return (await storage.getRawData<FlashcardDeck[]>(LOCAL_DECKS_KEY)) ?? [];
  },

  async saveDeck(deck: FlashcardDeck): Promise<void> {
    const decks = await this.getDecks();
    const existingIndex = decks.findIndex(d => d.id === deck.id);
    
    if (existingIndex >= 0) {
      decks[existingIndex] = deck;
    } else {
      decks.push(deck);
    }
    
    await storage.saveRawData(LOCAL_DECKS_KEY, decks);
  },

  async deleteDeck(deckId: string): Promise<void> {
    const decks = await this.getDecks();
    const filtered = decks.filter(d => d.id !== deckId);
    await storage.saveRawData(LOCAL_DECKS_KEY, filtered);
  },

  /** Get today's deck creation count for daily limit enforcement */
  async getTodayDeckCount(): Promise<number> {
    const raw = await storage.getRawData<Record<string, number>>(LOCAL_DAILY_TRACKING_KEY) || {};
    const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
    return raw[today] || 0;
  },

  /** Increment today's deck creation count */
  async incrementTodayDeckCount(): Promise<void> {
    const raw = await storage.getRawData<Record<string, number>>(LOCAL_DAILY_TRACKING_KEY) || {};
    const today = new Date().toISOString().split('T')[0];
    raw[today] = (raw[today] || 0) + 1;
    await storage.saveRawData(LOCAL_DAILY_TRACKING_KEY, raw);
  },

  /**
   * Check if the user can create a deck today based on their tier
   * Returns { allowed, remaining, message }
   */
  async checkDailyDeckLimit(_tier: string): Promise<{ allowed: boolean; remaining: number; message?: string }> {
    const limits = { maxDecksPerDay: 100, maxCardsPerDeck: 50 };
    const todayCount = await this.getTodayDeckCount();
    const remaining = Math.max(0, limits.maxDecksPerDay - todayCount);
    if (todayCount >= limits.maxDecksPerDay) {
      return {
        allowed: false,
        remaining: 0,
        message: `You've reached your daily limit of ${limits.maxDecksPerDay} decks.`
      };
    }
    return { allowed: true, remaining };
  },

  async generateFromText(text: string, title: string, cardCount: number = 10): Promise<Flashcard[]> {
    try {
      console.log('[FlashcardService] Generating', cardCount, 'flashcards via AI for:', title);

      const hasRealContent = text.length > 100 && !(text.startsWith('[File:') && text.includes('\nSize:'));
      if (!hasRealContent) {
        throw new Error('Note content is empty or contains only file metadata — no study material to generate from.');
      }

      const aiCards = await FlashcardApi.generateFromCloud(text, cardCount, title);
      /*
      const systemPrompt = `You are a flashcard generation assistant. Given the following study notes, create high-quality flashcards based ONLY on the content provided.

Rules:
- Generate exactly ${cardCount} flashcards (question/answer pairs) from the notes content below.
- Each flashcard should test an important concept, definition, or fact found in the notes.
- Return ONLY a valid JSON array. No preamble, no markdown, no code fences.
- Format: [{"front": "Question here?", "back": "Answer here.", "difficulty": "easy|medium|hard"}, ...]
- Difficulty should be "easy" for simple recall, "medium" for comprehension, "hard" for application.
- Make questions clear and specific. Answers should be concise but complete.
- Cover different aspects of the material: definitions, examples, comparisons, and key facts.
- Ignore any filenames, titles, or metadata — base the flashcards strictly on the content.`;

      const messages = [
        { role: "system", content: systemPrompt },
        { role: "user", content: `Notes:\n${text.substring(0, 8000)}` },
      ];

      const response = await simpleFreeAI.chatCompletion(
        messages,
        "general",
        {
          temperature: 0.4,
          maxTokens: Math.min(cardCount * 200, 4000),
          action: "flashcards",
        },
      );

      const content = response.choices?.[0]?.message?.content?.trim();
      if (!content) throw new Error("Empty AI response");

      // Parse the JSON array from the response
      const jsonMatch = content.match(/\[[\s\S]*?\]/);
      if (!jsonMatch) throw new Error("No JSON array found in AI response");

      const aiCards = JSON.parse(jsonMatch[0]);

      if (!Array.isArray(aiCards) || aiCards.length === 0) {
        throw new Error("AI returned invalid cards array");
      }

      */
      const tag = title.toLowerCase().replace(/\s+/g, '-');

      const cards: Flashcard[] = aiCards.slice(0, cardCount).map((c: any) => ({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        front: c.front || "Question",
        back: c.back || "Answer",
        cardType: (c.cardType === 'cloze' || c.cardType === 'mcq' || c.cardType === 'type') ? c.cardType : 'basic',
        options: c.options || undefined,
        correctIndex: c.correctIndex ?? undefined,
        clozeText: c.clozeText || undefined,
        difficulty: (c.difficulty === "easy" || c.difficulty === "medium" || c.difficulty === "hard")
          ? c.difficulty as "easy" | "medium" | "hard"
          : "medium",
        reviewCount: 0,
        correctCount: 0,
        ease: 2.5,
        interval: 0,
        repetitions: 0,
        createdAt: new Date().toISOString(),
        tags: [tag],
      }));

      console.log(`[FlashcardService] AI generated ${cards.length} flashcards`);
      return cards;
    } catch (error) {
      if (error instanceof Error && /not authenticated|upgrade|limit|subscription|forbidden/i.test(error.message)) {
        throw error;
      }

      console.error('[FlashcardService] AI generation failed, using rule-based fallback:', error);
      
      // Fallback: simple rule-based generation
      const cards: Flashcard[] = [];
      const lines = text.split('\n').filter(line => line.trim());
      
      for (const line of lines) {
        if (line.includes(':') && line.length > 10) {
          const [front, back] = line.split(':').map(s => s.trim());
          if (front && back && back.length > 3) {
            cards.push({
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
              front,
              back,
              cardType: 'basic',
              difficulty: 'medium',
              reviewCount: 0,
              correctCount: 0,
              ease: 2.5,
              interval: 0,
              repetitions: 0,
              createdAt: new Date().toISOString(),
              tags: [title.toLowerCase().replace(/\s+/g, '-')],
            });
          }
        }
      }

      const sentences = text.match(/[^\.!?]+[\.!?]+/g) || [];
      for (const sentence of sentences.slice(0, Math.ceil(cardCount / 2))) {
        const cleaned = sentence.trim();
        if (cleaned.length > 20 && cleaned.length < 200) {
          const words = cleaned.split(' ');
          if (words.length > 5) {
            const keyWordIndex = Math.floor(words.length / 2);
            const keyWord = words[keyWordIndex];
            const question = words.map((w, i) => i === keyWordIndex ? '____' : w).join(' ');
            
            cards.push({
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
              front: question,
              back: keyWord,
              cardType: 'cloze',
              clozeText: question.replace('____', `{{c1::${keyWord}}}`),
              difficulty: 'medium',
              reviewCount: 0,
              correctCount: 0,
              ease: 2.5,
              interval: 0,
              repetitions: 0,
              createdAt: new Date().toISOString(),
              tags: [title.toLowerCase().replace(/\s+/g, '-')],
            });
          }
        }
      }

      return cards.slice(0, cardCount);
    }
  },

  async createDeckFromNote(noteTitle: string, noteContent: string, cardCount: number = 10, noteId?: string): Promise<FlashcardDeck> {
    const cards = await this.generateFromText(noteContent, noteTitle, cardCount);
    
    const deck: FlashcardDeck = {
      id: `deck-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: `${noteTitle} - Flashcards`,
      description: `Generated from: ${noteTitle}`,
      cards,
      createdAt: new Date().toISOString(),
      totalReviews: 0,
      averageScore: 0,
    };

    await this.saveDeck(deck);
    await this.incrementTodayDeckCount();
    return deck;
  },

  async getDueCards(deckId: string): Promise<Flashcard[]> {
    const decks = await this.getDecks();
    const deck = decks.find(d => d.id === deckId);
    if (!deck) return [];

    const now = new Date();
    return deck.cards.filter(card => {
      if (!card.nextReview) return true; // New cards
      return new Date(card.nextReview) <= now;
    });
  },

  async reviewCard(deckId: string, cardId: string, rating: ReviewRating): Promise<void> {
    const decks = await this.getDecks();
    const deck = decks.find(d => d.id === deckId);
    if (!deck) return;

    const card = deck.cards.find(c => c.id === cardId);
    if (!card) return;

    const now = new Date();
    card.lastReviewed = now.toISOString();
    card.reviewCount++;
    if (rating >= 2) card.correctCount++; // Good and Easy count as correct

    const result = this.sm2(card, rating);
    card.interval = result.interval;
    card.ease = result.ease;
    card.repetitions = result.repetitions;
    card.nextReview = result.nextReview;

    deck.totalReviews++;
    deck.lastStudied = now.toISOString();
    deck.averageScore = deck.cards.reduce((sum, c) =>
      sum + (c.reviewCount > 0 ? c.correctCount / c.reviewCount : 0), 0
    ) / deck.cards.length;

    await this.saveDeck(deck);
  },

  async getStudySessions(): Promise<StudySession[]> {
    return (await storage.getRawData<StudySession[]>(LOCAL_SESSIONS_KEY)) ?? [];
  },

  async saveStudySession(session: StudySession): Promise<void> {
    const sessions = await this.getStudySessions();
    sessions.push(session);
    // Keep only last 100 sessions
    if (sessions.length > 100) {
      sessions.splice(0, sessions.length - 100);
    }
    await storage.saveRawData(LOCAL_SESSIONS_KEY, sessions);
  },
};
