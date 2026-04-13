-- Add RLS policies for scoped class representative management
-- This ensures only admins can manage class rep roles in class_enrollments

-- Policy: Users can view their own enrollments
CREATE POLICY "Users can view own enrollments" ON public.class_enrollments
FOR SELECT USING (auth.uid() = user_id);

-- Policy: Users can insert class enrollments (for self-enrollment)
CREATE POLICY "Users can enroll themselves in classes" ON public.class_enrollments
FOR INSERT WITH CHECK (
  auth.uid() = user_id
  AND role = 'student' -- Only students can self-enroll
);

-- Policy: Users can update their own enrollment (except role changes to class_rep)
CREATE POLICY "Users can update own enrollment" ON public.class_enrollments
FOR UPDATE USING (auth.uid() = user_id)
WITH CHECK (
  auth.uid() = user_id 
  AND role != 'class_rep' -- Cannot change role to class_rep
);

-- Policy: Service role can manage all enrollments
CREATE POLICY "Service role can manage enrollments" ON public.class_enrollments
FOR ALL USING (
  auth.jwt()->>'role' = 'service_role'
);
