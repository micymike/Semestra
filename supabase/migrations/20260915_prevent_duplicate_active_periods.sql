-- Migration: Prevent duplicate active academic periods per class
-- Date: 2026-09-15
-- 
-- This migration enforces that only ONE active, non-archived academic period
-- can exist per class at the database level. This prevents the bug where
-- multiple active periods cause units from different semesters to get merged.
--
-- Before creating the unique index, we need to clean up any existing duplicates.

-- Step 1: Find and archive duplicate active periods (keep the one with the highest sequence)
-- This is a safety cleanup before adding the constraint
WITH duplicates AS (
  SELECT id
  FROM academic_periods ap1
  WHERE is_active = true 
    AND is_archived = false
    AND class_id IS NOT NULL
    AND id NOT IN (
      -- Keep the period with the highest sequence per class
      SELECT DISTINCT ON (class_id) id
      FROM academic_periods
      WHERE is_active = true 
        AND is_archived = false
        AND class_id IS NOT NULL
      ORDER BY class_id, sequence DESC
    )
)
UPDATE academic_periods
SET is_active = false,
    is_archived = true,
    end_date = COALESCE(end_date, CURRENT_DATE),
    updated_at = NOW()
WHERE id IN (SELECT id FROM duplicates);

-- Step 2: Create partial unique index — only one active period per class
-- This will fail if any duplicates remain after Step 1, which is intentional
CREATE UNIQUE INDEX IF NOT EXISTS academic_periods_one_active_per_class
ON academic_periods (class_id)
WHERE is_active = true AND is_archived = false;

-- Step 3: Also add a comment for documentation
COMMENT ON INDEX academic_periods_one_active_per_class IS 
  'Ensures only one active, non-archived academic period exists per class. Prevents unit merging across semesters.';