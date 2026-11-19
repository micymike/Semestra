-- Space/case-insensitive title search (so "sma23" matches "SMA 2301 ...").
-- NOTE: lower() must run BEFORE the strip — the first version of this file
-- had it outside, which deleted uppercase letters instead of lowering them.
-- The fix migration 20261119b drops and re-adds the column correctly.
ALTER TABLE files ADD COLUMN IF NOT EXISTS title_norm text
  GENERATED ALWAYS AS (regexp_replace(lower(COALESCE(title, '')), '[^a-z0-9]', '', 'g')) STORED;
CREATE INDEX IF NOT EXISTS files_title_norm_trgm_idx
  ON files USING gin (title_norm gin_trgm_ops);
