-- Fix infinite recursion in class_enrollments RLS policies
-- Drop all existing policies and recreate them properly

-- Drop all existing policies
DROP POLICY IF EXISTS "Users can view enrollments" ON public.class_enrollments;
DROP POLICY IF EXISTS "Users can insert enrollments" ON public.class_enrollments;
DROP POLICY IF EXISTS "Users can update own enrollments" ON public.class_enrollments;
DROP POLICY IF EXISTS "Users can delete own enrollments" ON public.class_enrollments;
DROP POLICY IF EXISTS "Only admins can manage class rep roles" ON public.class_enrollments;
DROP POLICY IF EXISTS "Users can view class enrollments" ON public.class_enrollments;
DROP POLICY IF EXISTS "Users can enroll themselves in classes" ON public.class_enrollments;
DROP POLICY IF EXISTS "Only admins can delete class enrollments" ON public.class_enrollments;
DROP POLICY IF EXISTS "Users cannot promote themselves" ON public.class_enrollments;
DROP POLICY IF EXISTS "Users can update own enrollment" ON public.class_enrollments;
DROP POLICY IF EXISTS "Service role can manage enrollments" ON public.class_enrollments;
DROP POLICY IF EXISTS "Users can view own enrollments" ON public.class_enrollments;

-- Create simple, non-recursive policies

-- Policy: Users can view their own enrollments
CREATE POLICY "Users can view own enrollments" ON public.class_enrollments
FOR SELECT USING (auth.uid() = user_id);

-- Policy: Users can insert their own student enrollments
CREATE POLICY "Users can insert own enrollments" ON public.class_enrollments
FOR INSERT WITH CHECK (
  auth.uid() = user_id
  AND role = 'student'
);

-- Policy: Users can update their own basic enrollment info (not role)
CREATE POLICY "Users can update own enrollments" ON public.class_enrollments
FOR UPDATE USING (auth.uid() = user_id)
WITH CHECK (
  auth.uid() = user_id 
  AND role IN ('student') -- Only allow student role for self-updates
);

-- Policy: Service role has full access
CREATE POLICY "Service role full access" ON public.class_enrollments
FOR ALL USING (auth.jwt()->>'role' = 'service_role');
