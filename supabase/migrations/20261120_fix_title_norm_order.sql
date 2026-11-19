-- Repairs 20261119_files_title_norm: the first version applied lower() AFTER
-- stripping, which deleted uppercase letters instead of lowering them
-- ("SMA 2303..." became "2303roupheoryotes"). lower() must run FIRST.
-- Safe to run whether or not the old version applied (convergent).
ALTER TABLE files DROP COLUMN IF EXISTS title_norm;
ALTER TABLE files ADD COLUMN title_norm text
  GENERATED ALWAYS AS (regexp_replace(lower(COALESCE(title, '')), '[^a-z0-9]', '', 'g')) STORED;
DROP INDEX IF EXISTS files_title_norm_trgm_idx;
CREATE INDEX files_title_norm_trgm_idx ON files USING gin (title_norm gin_trgm_ops);
