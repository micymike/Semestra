-- ============================================================
-- MIGRATION: course_change_and_visibility_v1
-- Date: 2026-03-28
-- Description:
--   1. enrollments  — add lifecycle fields (is_active, ended_at, ended_reason)
--   2. student_academic_info — add archival fields (is_archived, archived_at, archived_reason)
--   3. files — add ownership_scope + original_uploader_role
--   4. Performance indexes for visibility queries
--   5. Updated RLS on files to check active course enrollment
-- ============================================================

-- ────────────────────────────────────────────────────────────
-- 1. ENROLLMENTS — Add lifecycle fields
-- ────────────────────────────────────────────────────────────

ALTER TABLE public.enrollments
  ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS ended_at timestamptz,
  ADD COLUMN IF NOT EXISTS ended_reason text
    CHECK (ended_reason IS NULL OR ended_reason IN (
      'course_change', 'graduation', 'withdrawal', 'admin_removal'
    ));

-- Backfill: all existing enrollments are considered active
UPDATE public.enrollments
SET is_active = true
WHERE is_active IS NULL;

-- Drop the old broad unique constraint that prevents multiple enrollment rows
-- per user per course (which we now need for historical records).
-- The old constraint was: UNIQUE(user_id, course_id)
-- We replace it with a PARTIAL unique index enforcing only ONE active row.
DO $$
BEGIN
  -- Drop if any unique constraint exists on (user_id, course_id)
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.enrollments'::regclass
      AND contype = 'u'
      AND conname ILIKE '%user_id%course_id%'
  ) THEN
    EXECUTE 'ALTER TABLE public.enrollments DROP CONSTRAINT ' ||
      (SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.enrollments'::regclass
         AND contype = 'u'
         AND conname ILIKE '%user_id%course_id%'
       LIMIT 1);
  END IF;
END $$;

-- Partial unique index: only ONE active enrollment per (user_id, course_id)
DROP INDEX IF EXISTS enrollments_active_unique;
CREATE UNIQUE INDEX enrollments_active_unique
  ON public.enrollments (user_id, course_id)
  WHERE is_active = true;

-- ────────────────────────────────────────────────────────────
-- 2. STUDENT_ACADEMIC_INFO — Add soft-archival fields
-- ────────────────────────────────────────────────────────────

ALTER TABLE public.student_academic_info
  ADD COLUMN IF NOT EXISTS is_archived boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS archived_reason text
    CHECK (archived_reason IS NULL OR archived_reason IN (
      'course_change', 'admin_reset', 'data_correction'
    ));

-- Backfill: all existing rows are active (non-archived)
UPDATE public.student_academic_info
SET is_archived = false
WHERE is_archived IS NULL;

-- Drop the old broad unique constraint so we can keep historical rows per user
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.student_academic_info'::regclass
      AND contype = 'u'
      AND conname ILIKE '%user_id%'
  ) THEN
    EXECUTE 'ALTER TABLE public.student_academic_info DROP CONSTRAINT ' ||
      (SELECT conname FROM pg_constraint
       WHERE conrelid = 'public.student_academic_info'::regclass
         AND contype = 'u'
         AND conname ILIKE '%user_id%'
       LIMIT 1);
  END IF;
END $$;

-- Partial unique index: only ONE non-archived academic info row per user
DROP INDEX IF EXISTS student_academic_info_active_unique;
CREATE UNIQUE INDEX student_academic_info_active_unique
  ON public.student_academic_info (user_id)
  WHERE is_archived = false;

-- ────────────────────────────────────────────────────────────
-- 3. FILES — Add ownership scope
-- ────────────────────────────────────────────────────────────

ALTER TABLE public.files
  ADD COLUMN IF NOT EXISTS ownership_scope text NOT NULL DEFAULT 'community'
    CHECK (ownership_scope IN ('community', 'personal')),
  ADD COLUMN IF NOT EXISTS original_uploader_role text;

-- Backfill: existing files are community assets
UPDATE public.files
SET ownership_scope = 'community'
WHERE ownership_scope IS NULL OR ownership_scope = '';

-- ────────────────────────────────────────────────────────────
-- 4. PERFORMANCE INDEXES for visibility queries
-- ────────────────────────────────────────────────────────────

-- Speed up "get all periods up to sequence N for a course + cohort" queries
DROP INDEX IF EXISTS idx_academic_periods_course_sequence;
CREATE INDEX idx_academic_periods_course_sequence
  ON public.academic_periods (course_id, joining_year, sequence);

-- Speed up unit lookups by period + course
DROP INDEX IF EXISTS idx_units_period_course;
CREATE INDEX idx_units_period_course
  ON public.units (period_id, course_id);

-- Speed up file lookups by unit + scope
DROP INDEX IF EXISTS idx_files_unit_scope;
CREATE INDEX idx_files_unit_scope
  ON public.files (unit_id, ownership_scope);

-- Speed up active enrollment lookups
DROP INDEX IF EXISTS idx_enrollments_user_active;
CREATE INDEX idx_enrollments_user_active
  ON public.enrollments (user_id, is_active);

-- Speed up active academic info lookups
DROP INDEX IF EXISTS idx_student_academic_info_user_active;
CREATE INDEX idx_student_academic_info_user_active
  ON public.student_academic_info (user_id, is_archived);

-- ────────────────────────────────────────────────────────────
-- 5. RLS POLICIES — Files: enforce active course enrollment
-- ────────────────────────────────────────────────────────────

-- Drop stale policies from fix_files_rls.sql that reference unit_enrollments (ghost table)
DROP POLICY IF EXISTS "Users can view files" ON public.files;
DROP POLICY IF EXISTS "Users can insert files" ON public.files;
DROP POLICY IF EXISTS "Users can update own files" ON public.files;
DROP POLICY IF EXISTS "Users can delete own files" ON public.files;

-- VIEW: student can view files if they have an active enrollment in the course
--       that the file's unit belongs to.
CREATE POLICY "Users can view files in active course"
ON public.files FOR SELECT
USING (
  auth.role() = 'authenticated'
  AND (
    -- File is linked to a unit in a course the user is actively enrolled in
    unit_id IS NOT NULL AND unit_id IN (
      SELECT u.id FROM public.units u
      JOIN public.enrollments e
        ON e.course_id = u.course_id
       AND e.user_id = auth.uid()
       AND e.is_active = true
    )
    OR
    -- OR file is linked directly to a course the user is enrolled in
    (unit_id IS NULL AND course_id IS NOT NULL AND course_id IN (
      SELECT e.course_id FROM public.enrollments e
      WHERE e.user_id = auth.uid() AND e.is_active = true
    ))
  )
);

-- INSERT: only authenticated users uploading to their active course
CREATE POLICY "Users can upload files to active course"
ON public.files FOR INSERT
WITH CHECK (
  auth.role() = 'authenticated'
  AND uploader_id = auth.uid()
  AND (
    unit_id IS NOT NULL AND unit_id IN (
      SELECT u.id FROM public.units u
      JOIN public.enrollments e
        ON e.course_id = u.course_id
       AND e.user_id = auth.uid()
       AND e.is_active = true
    )
    OR
    (unit_id IS NULL AND course_id IS NOT NULL AND course_id IN (
      SELECT e.course_id FROM public.enrollments e
      WHERE e.user_id = auth.uid() AND e.is_active = true
    ))
  )
);

-- UPDATE: uploader can update personal files; class_rep can update community files
--         in their ACTIVE course only
CREATE POLICY "Users can update files with active enrollment"
ON public.files FOR UPDATE
USING (
  auth.role() = 'authenticated'
  AND (
    -- Own personal files
    (uploader_id = auth.uid() AND ownership_scope = 'personal')
    OR
    -- Community files: must have active class_rep or admin enrollment in that course
    (
      ownership_scope = 'community'
      AND (
        unit_id IS NOT NULL AND unit_id IN (
          SELECT u.id FROM public.units u
          JOIN public.enrollments e
            ON e.course_id = u.course_id
           AND e.user_id = auth.uid()
           AND e.is_active = true
           AND e.role IN ('class_rep', 'lecturer')
        )
      )
    )
  )
);

-- DELETE: own personal files only, or class_rep in active course for community
CREATE POLICY "Users can delete files with active enrollment"
ON public.files FOR DELETE
USING (
  auth.role() = 'authenticated'
  AND (
    -- Own personal files
    (uploader_id = auth.uid() AND ownership_scope = 'personal')
    OR
    -- Community files: must be class_rep with ACTIVE enrollment in that course
    (
      ownership_scope = 'community'
      AND unit_id IS NOT NULL AND unit_id IN (
        SELECT u.id FROM public.units u
        JOIN public.enrollments e
          ON e.course_id = u.course_id
         AND e.user_id = auth.uid()
         AND e.is_active = true
         AND e.role IN ('class_rep', 'lecturer')
      )
    )
  )
);
