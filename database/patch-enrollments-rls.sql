-- Patch: Add missing UPDATE RLS policy on enrollments
-- Run this in your Supabase SQL editor
-- Without this, upsert (INSERT … ON CONFLICT DO UPDATE) fails with error 42501

-- Also replace the INSERT policy with WITH CHECK so it is consistent
DROP POLICY IF EXISTS "Users can update own enrollments" ON enrollments;

CREATE POLICY "Users can update own enrollments" ON enrollments
    FOR UPDATE USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);
