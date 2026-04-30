export interface Flashcard {
  question: string;
  answer: string;
}

export interface FlashcardSession {
  cards: Flashcard[];
  sourceFileName: string;
  currentIndex?: number;
  correctCount?: number;
  revealed?: boolean;
}

export interface FlashcardGenerationResult {
  success: boolean;
  cards: Flashcard[];
  error?: string;
  wordCount?: number;
  characterCount?: number;
}

export type FlashcardStep = 'picker' | 'session' | 'complete';
