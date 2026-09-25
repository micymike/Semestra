import { storage } from './storage';
import { FlashcardDeck, Flashcard, ReviewRating, CardType } from './flashcard-service';
import { CramModeService, CramSession } from './cram-mode-service';

export type Difficulty = 'easy' | 'medium' | 'hard';
export type ReviewOutcome = 'correct' | 'incorrect' | 'unseen';
export type SortOption = 'random' | 'difficulty-desc' | 'difficulty-asc' | 'due-first' | 'worst-first';

export interface StudyFilter {
  tags?: string[];
  tagsExclusive?: boolean;
  difficulty?: Difficulty[];
  cardTypes?: CardType[];
  reviewOutcome?: ReviewOutcome[];
  onlyWrongLastSession?: boolean;
  dueOnly?: boolean;
  limit?: number;
  sortBy?: SortOption;
}

export interface SessionHistoryEntry {
  sessionId: string;
  deckId: string;
  timestamp: string;
  results: Record<string, { cardId: string; rating: ReviewRating; correct: boolean }>;
}

const SESSION_HISTORY_KEY = '@semestra_session_history';
const FILTER_PRESETS_KEY = '@semestra_filter_presets';
const LAST_FILTER_KEY = '@semestra_last_filter';

export interface FilterPreset {
  id: string;
  name: string;
  icon: string;
  filter: StudyFilter;
}

export const DEFAULT_PRESETS: FilterPreset[] = [
  {
    id: 'exam-prep',
    name: 'Exam Prep',
    icon: 'graduationcap.fill',
    filter: { sortBy: 'difficulty-desc', dueOnly: false },
  },
  {
    id: 'quick-review',
    name: 'Quick Review',
    icon: 'clock.fill',
    filter: { dueOnly: true, limit: 20, sortBy: 'random' },
  },
  {
    id: 'weak-spots',
    name: 'Weak Spots',
    icon: 'exclamationmark.triangle.fill',
    filter: { reviewOutcome: ['incorrect'], difficulty: ['hard'], sortBy: 'worst-first' },
  },
  {
    id: 'hard-only',
    name: 'Hard Cards',
    icon: 'flame.fill',
    filter: { difficulty: ['hard'], sortBy: 'worst-first' },
  },
];

export const StudyFilterService = {
  async getSessionHistory(deckId?: string): Promise<SessionHistoryEntry[]> {
    const all = (await storage.getRawData<SessionHistoryEntry[]>(SESSION_HISTORY_KEY)) ?? [];
    if (deckId) return all.filter(s => s.deckId === deckId).slice(-20);
    return all;
  },

  async saveSessionHistory(entry: SessionHistoryEntry): Promise<void> {
    const all = (await storage.getRawData<SessionHistoryEntry[]>(SESSION_HISTORY_KEY)) ?? [];
    all.push(entry);
    const deckSessions = all.filter(s => s.deckId === entry.deckId);
    if (deckSessions.length > 20) {
      const toRemove = deckSessions.slice(0, deckSessions.length - 20);
      const toRemoveIds = new Set(toRemove.map(s => s.sessionId));
      const filtered = all.filter(s => !toRemoveIds.has(s.sessionId));
      await storage.saveRawData(SESSION_HISTORY_KEY, filtered);
    } else {
      await storage.saveRawData(SESSION_HISTORY_KEY, all);
    }
  },

  async getLastSessionForDeck(deckId: string): Promise<SessionHistoryEntry | null> {
    const history = await this.getSessionHistory(deckId);
    return history.length > 0 ? history[history.length - 1] : null;
  },

  async getLastCramForDeck(deckId: string): Promise<CramSession | null> {
    return await CramModeService.getLastCramForDeck(deckId);
  },

  async saveLastFilter(deckId: string, filter: StudyFilter): Promise<void> {
    const all = (await storage.getRawData<Record<string, StudyFilter>>(LAST_FILTER_KEY)) ?? {};
    all[deckId] = filter;
    await storage.saveRawData(LAST_FILTER_KEY, all);
  },

  async getLastFilter(deckId: string): Promise<StudyFilter | null> {
    const all = (await storage.getRawData<Record<string, StudyFilter>>(LAST_FILTER_KEY)) ?? {};
    return all[deckId] ?? null;
  },

  async getPresets(): Promise<FilterPreset[]> {
    const custom = (await storage.getRawData<FilterPreset[]>(FILTER_PRESETS_KEY)) ?? [];
    return [...DEFAULT_PRESETS, ...custom];
  },

  getAllTags(deck: FlashcardDeck): string[] {
    const tagSet = new Set<string>();
    for (const card of deck.cards) {
      for (const tag of card.tags) tagSet.add(tag);
    }
    return Array.from(tagSet).sort();
  },

  getCardOutcome(
    cardId: string,
    lastSession: SessionHistoryEntry | null,
    lastCram: CramSession | null
  ): ReviewOutcome {
    if (lastSession && lastSession.results[cardId]) {
      return lastSession.results[cardId].correct ? 'correct' : 'incorrect';
    }
    if (lastCram && lastCram.grades[cardId] !== undefined) {
      return lastCram.grades[cardId] >= 2 ? 'correct' : 'incorrect';
    }
    return 'unseen';
  },

  applyFilter(
    deck: FlashcardDeck,
    filter: StudyFilter,
    lastSession: SessionHistoryEntry | null,
    lastCram: CramSession | null
  ): Flashcard[] {
    let cards = [...deck.cards];

    if (filter.tags?.length) {
      cards = cards.filter(c =>
        filter.tagsExclusive
          ? filter.tags.every(t => c.tags.includes(t))
          : filter.tags.some(t => c.tags.includes(t))
      );
    }

    if (filter.difficulty?.length) {
      cards = cards.filter(c => filter.difficulty!.includes(c.difficulty));
    }

    if (filter.cardTypes?.length) {
      cards = cards.filter(c => filter.cardTypes!.includes(c.cardType));
    }

    if (filter.onlyWrongLastSession) {
      cards = cards.filter(c => {
        const outcome = this.getCardOutcome(c.id, lastSession, lastCram);
        return outcome === 'incorrect';
      });
    } else if (filter.reviewOutcome?.length) {
      cards = cards.filter(c => {
        const outcome = this.getCardOutcome(c.id, lastSession, lastCram);
        return filter.reviewOutcome!.includes(outcome);
      });
    }

    if (filter.dueOnly) {
      cards = cards.filter(c => !c.nextReview || new Date(c.nextReview) <= new Date());
    }

    cards = this.sortCards(cards, filter.sortBy || 'random');

    if (filter.limit && filter.limit > 0) {
      cards = cards.slice(0, filter.limit);
    }

    return cards;
  },

  sortCards(cards: Flashcard[], sortBy: SortOption): Flashcard[] {
    const sorted = [...cards];
    switch (sortBy) {
      case 'difficulty-desc':
        return sorted.sort((a, b) => this.difficultyRank(b.difficulty) - this.difficultyRank(a.difficulty));
      case 'difficulty-asc':
        return sorted.sort((a, b) => this.difficultyRank(a.difficulty) - this.difficultyRank(b.difficulty));
      case 'due-first':
        return sorted.sort((a, b) => {
          const aDue = !a.nextReview || new Date(a.nextReview) <= new Date();
          const bDue = !b.nextReview || new Date(b.nextReview) <= new Date();
          return (bDue ? 1 : 0) - (aDue ? 1 : 0);
        });
      case 'worst-first':
        return sorted.sort((a, b) => (a.ease || 2.5) - (b.ease || 2.5));
      case 'random':
      default:
        return sorted.sort(() => Math.random() - 0.5);
    }
  },

  difficultyRank(d: Difficulty): number {
    return d === 'hard' ? 3 : d === 'medium' ? 2 : 1;
  },

  countMatching(
    deck: FlashcardDeck,
    filter: StudyFilter,
    lastSession: SessionHistoryEntry | null,
    lastCram: CramSession | null
  ): number {
    return this.applyFilter(deck, filter, lastSession, lastCram).length;
  },
};