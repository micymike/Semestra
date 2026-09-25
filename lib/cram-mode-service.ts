import { storage } from './storage';
import { FlashcardService, FlashcardDeck, Flashcard, ReviewRating } from './flashcard-service';

export type CramMode = 'cram-all' | 'cram-due' | 'cram-forgotten';

export interface CramSession {
  id: string;
  deckId: string;
  deckName: string;
  mode: CramMode;
  startedAt: string;
  endedAt?: string;
  cardsStudied: string[];
  grades: Record<string, ReviewRating>;
  sm2Snapshot: Record<string, { ease: number; interval: number; repetitions: number }>;
  appliedToSm2: boolean;
}

const CRAM_SESSIONS_KEY = '@semestra_cram_sessions';
const ACTIVE_CRAM_KEY = '@semestra_active_cram';

export const CramModeService = {
  async getActiveCram(): Promise<CramSession | null> {
    return await storage.getRawData<CramSession>(ACTIVE_CRAM_KEY);
  },

  async startCram(deck: FlashcardDeck, mode: CramMode): Promise<{ session: CramSession; cards: Flashcard[] }> {
    let cards: Flashcard[];
    switch (mode) {
      case 'cram-all':
        cards = [...deck.cards];
        break;
      case 'cram-due':
        cards = deck.cards.filter(c => !c.nextReview || new Date(c.nextReview) <= new Date());
        if (cards.length === 0) cards = [...deck.cards];
        break;
      case 'cram-forgotten':
        cards = deck.cards.filter(c => c.repetitions === 0 || c.ease < 1.5);
        if (cards.length === 0) cards = [...deck.cards];
        break;
    }

    cards.sort(() => Math.random() - 0.5);

    const sm2Snapshot: Record<string, { ease: number; interval: number; repetitions: number }> = {};
    for (const card of cards) {
      sm2Snapshot[card.id] = {
        ease: card.ease || 2.5,
        interval: card.interval || 0,
        repetitions: card.repetitions || 0,
      };
    }

    const session: CramSession = {
      id: `cram-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      deckId: deck.id,
      deckName: deck.name,
      mode,
      startedAt: new Date().toISOString(),
      cardsStudied: cards.map(c => c.id),
      grades: {},
      sm2Snapshot,
      appliedToSm2: false,
    };

    await storage.saveRawData(ACTIVE_CRAM_KEY, session);
    return { session, cards };
  },

  async gradeCard(sessionId: string, cardId: string, rating: ReviewRating): Promise<void> {
    const session = await this.getActiveCram();
    if (!session || session.id !== sessionId) return;
    session.grades[cardId] = rating;
    await storage.saveRawData(ACTIVE_CRAM_KEY, session);
  },

  async endCram(applyToSm2: boolean): Promise<CramSession | null> {
    const session = await this.getActiveCram();
    if (!session) return null;

    session.endedAt = new Date().toISOString();
    session.appliedToSm2 = applyToSm2;

    if (applyToSm2) {
      for (const [cardId, rating] of Object.entries(session.grades)) {
        await FlashcardService.reviewCard(session.deckId, cardId, rating as ReviewRating);
      }
    }

    const history = (await storage.getRawData<CramSession[]>(CRAM_SESSIONS_KEY)) ?? [];
    history.push(session);
    if (history.length > 50) history.splice(0, history.length - 50);
    await storage.saveRawData(CRAM_SESSIONS_KEY, history);
    await storage.saveRawData(ACTIVE_CRAM_KEY, null);

    return session;
  },

  async getCramHistory(): Promise<CramSession[]> {
    return (await storage.getRawData<CramSession[]>(CRAM_SESSIONS_KEY)) ?? [];
  },

  async getLastCramForDeck(deckId: string): Promise<CramSession | null> {
    const history = await this.getCramHistory();
    const deckSessions = history.filter(s => s.deckId === deckId);
    return deckSessions.length > 0 ? deckSessions[deckSessions.length - 1] : null;
  },

  getCramStats(session: CramSession): { total: number; correct: number; incorrect: number; unseen: number } {
    const total = session.cardsStudied.length;
    let correct = 0, incorrect = 0, unseen = 0;
    for (const cardId of session.cardsStudied) {
      const grade = session.grades[cardId];
      if (grade === undefined) unseen++;
      else if (grade >= 2) correct++;
      else incorrect++;
    }
    return { total, correct, incorrect, unseen };
  },

  getModeLabel(mode: CramMode): string {
    switch (mode) {
      case 'cram-all': return 'Study All Cards';
      case 'cram-due': return 'Study Due + New';
      case 'cram-forgotten': return 'Study Forgotten';
    }
  },

  getModeDescription(mode: CramMode): string {
    switch (mode) {
      case 'cram-all': return 'Every card in the deck, regardless of schedule';
      case 'cram-due': return 'Cards due for review plus new cards';
      case 'cram-forgotten': return 'Cards you struggle with (low ease or never correct)';
    }
  },
};