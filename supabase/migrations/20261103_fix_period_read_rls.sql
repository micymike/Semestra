-- Fix: period tables are unreadable to app users (RLS enabled, zero SELECT
-- policies). resolveActivePeriod therefore always returns null and the units
-- screen falls back to dumping every semester (e.g. 2024SE11 showing 19 units
-- across 3 period groups). Grant enrolled users read access to their classes'
-- periods. Idempotent: safe to re-run.

-- academic_periods: reps resolve the active period by class_id here.
DROP POLICY IF EXISTS "Enrolled users can view class periods" ON public.academic_periods;
CREATE POLICY "Enrolled users can view class periods"
ON public.academic_periods FOR SELECT
USING (
  auth.role() = 'authenticated'
  AND EXISTS (
    SELECT 1 FROM public.class_enrollments e
    WHERE e.class_id = academic_periods.class_id
    AND e.user_id = auth.uid()
    AND e.is_active = true
  )
);

-- class_periods: students resolve the active period by (class_id, year) here.
-- (An older migration intended USING (true); this guarantees at least
-- enrolled-user reads regardless of what actually applied in prod.)
DROP POLICY IF EXISTS "Enrolled users can view class year periods" ON public.class_periods;
CREATE POLICY "Enrolled users can view class year periods"
ON public.class_periods FOR SELECT
USING (
  auth.role() = 'authenticated'
  AND EXISTS (
    SELECT 1 FROM public.class_enrollments e
    WHERE e.class_id = class_periods.class_id
    AND e.user_id = auth.uid()
    AND e.is_active = true
  )
);
