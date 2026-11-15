-- Units: the same unit code (e.g. SMA 2100 Discrete Mathematics) is
-- legitimately taught in different classes and semesters, so a GLOBAL
-- UNIQUE(code) wrongly blocks class reps from adding it to their own class.
-- Scope code uniqueness to the academic period instead: the same code may
-- appear in different classes/periods, but never twice in one period.
--
-- NOTE: 25 legacy rows have period_id IS NULL (pre-period imports). Postgres
-- treats NULLs as distinct in UNIQUE constraints, so those rows neither
-- block nor conflict — verified 0 duplicate (code, period_id) pairs before
-- this change (2026-11-15).

ALTER TABLE public.units DROP CONSTRAINT IF EXISTS units_code_key;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'units_code_period_unique') THEN
    ALTER TABLE public.units ADD CONSTRAINT units_code_period_unique UNIQUE (code, period_id);
  END IF;
END $$;
