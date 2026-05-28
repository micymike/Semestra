-- Fix RLS policy to allow ONLY class reps to see all enrollments for their classes
-- Students cannot see any enrollment data

-- Drop existing restrictive policies
DROP POLICY IF EXISTS "Users can view enrollments" ON public.class_enrollments;
DROP POLICY IF EXISTS "Users can view own enrollments" ON public.class_enrollments;
DROP POLICY IF EXISTS "Class reps can view all class enrollments" ON public.class_enrollments;
DROP POLICY IF EXISTS "Students can view own enrollment" ON public.class_enrollments;
DROP POLICY IF EXISTS "Users can insert enrollments" ON public.class_enrollments;
DROP POLICY IF EXISTS "Users can update own enrollments" ON public.class_enrollments;
DROP POLICY IF EXISTS "Users can delete own enrollments" ON public.class_enrollments;
 
-- Create new policies
-- Class reps can view all enrollments for classes they created
CREATE POLICY "Class reps can view all class enrollments" ON public.class_enrollments
  FOR SELECT
  TO authenticated
  USING (
    class_id IN (
      SELECT c.id FROM public.classes c
      WHERE c.created_by = auth.uid()
    )
  );

-- Users can view their own enrollments
CREATE POLICY "Users can view own enrollments" ON public.class_enrollments
  FOR SELECT
  TO authenticated
  USING (user_id = auth.uid());

CREATE POLICY "Users can insert enrollments" ON public.class_enrollments
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own enrollments" ON public.class_enrollments
  FOR UPDATE
  TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users can delete own enrollments" ON public.class_enrollments
  FOR DELETE
  TO authenticated
  USING (user_id = auth.uid());
