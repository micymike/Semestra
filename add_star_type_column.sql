-- Add star_type column to the files table
-- This column will track whether a star is for everyone or just for the current user

ALTER TABLE files 
ADD COLUMN star_type VARCHAR(20) DEFAULT 'everyone' CHECK (star_type IN ('everyone', 'me'));

-- Add index for better performance on star queries
CREATE INDEX idx_files_star_type ON files(star_type);

-- Add is_pinned column (missing from current schema)
ALTER TABLE files 
ADD COLUMN is_pinned BOOLEAN DEFAULT false;

-- Add pin_type column if it doesn't exist yet
ALTER TABLE files 
ADD COLUMN pin_type VARCHAR(20) DEFAULT 'everyone' CHECK (pin_type IN ('everyone', 'me'));

-- Add index for pin queries
CREATE INDEX idx_files_pin_type ON files(pin_type);

-- Add index for is_pinned queries
CREATE INDEX idx_files_is_pinned ON files(is_pinned);

-- Note: We'll update existing records when they are starred/pinned through the app
-- The UPDATE statements are removed because the columns may not exist yet
