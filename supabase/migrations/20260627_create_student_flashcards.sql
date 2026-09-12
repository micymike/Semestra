-- Migration: Create student_flashcards table for cloud-synced flashcards
-- Free users: local-only (AsyncStorage)
-- GO & Premium users: can also save to cloud

CREATE TABLE IF NOT EXISTS student_flashcards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  deck_id TEXT,
  front TEXT NOT NULL,
  back TEXT NOT NULL,
  difficulty TEXT DEFAULT 'medium',
  tags TEXT[] DEFAULT '{}',
  source_note_id TEXT,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_student_flashcards_user_id ON student_flashcards(user_id);
CREATE INDEX IF NOT EXISTS idx_student_flashcards_deck_id ON student_flashcards(deck_id);

-- Table for tracking flashcard scores (game mode)
CREATE TABLE IF NOT EXISTS flashcard_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  score INTEGER NOT NULL,
  bonus INTEGER DEFAULT 0,
  num_questions INTEGER NOT NULL,
  correct_count INTEGER DEFAULT 0,
  deck_id TEXT,
  timestamp TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_flashcard_scores_user_id ON flashcard_scores(user_id);

-- Enable RLS
ALTER TABLE student_flashcards ENABLE ROW LEVEL SECURITY;
ALTER TABLE flashcard_scores ENABLE ROW LEVEL SECURITY;

-- RLS: users can only see their own flashcards
CREATE POLICY "Users can view own flashcards"
  ON student_flashcards FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own flashcards"
  ON student_flashcards FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own flashcards"
  ON student_flashcards FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own flashcards"
  ON student_flashcards FOR DELETE
  USING (auth.uid() = user_id);

-- RLS: users can only see their own scores
CREATE POLICY "Users can view own scores"
  ON flashcard_scores FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own scores"
  ON flashcard_scores FOR INSERT
  WITH CHECK (auth.uid() = user_id);
