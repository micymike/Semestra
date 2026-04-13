-- Add class_rep_invite_codes functionality
-- This migration adds support for class representative invitation codes

-- Add is_class_rep field to existing invite_codes table
ALTER TABLE public.invite_codes 
ADD COLUMN is_class_rep BOOLEAN DEFAULT FALSE;

-- Add comment to explain the new field
COMMENT ON COLUMN public.invite_codes.is_class_rep IS 'TRUE if this code should assign class_rep role, FALSE for regular student enrollment';

-- Add index for better query performance
CREATE INDEX idx_invite_codes_class_rep ON public.invite_codes(is_class_rep, is_active, code);

-- RLS Policy: Allow users to create class rep invite codes if they're admin or class_rep
CREATE POLICY "Users can create class rep invite codes" ON public.invite_codes
FOR INSERT WITH CHECK (
  auth.uid() = created_by
  AND (
    -- Admins can create any type of invite code
    EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin')
    OR
    -- Class reps can only create student invite codes (not class rep codes)
    (EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'class_rep') AND is_class_rep = FALSE)
  )
);

-- RLS Policy: Allow users to view invite codes they created or for their enrolled classes
CREATE POLICY "Users can view invite codes" ON public.invite_codes
FOR SELECT USING (
  auth.uid() = created_by
  OR EXISTS (
    SELECT 1 FROM public.class_enrollments ce 
    WHERE ce.user_id = auth.uid() 
    AND ce.is_active = TRUE
    AND EXISTS (
      SELECT 1 FROM public.units u
      WHERE u.class_id = ce.class_id
      AND EXISTS (
        SELECT 1 FROM public.class_enrollments ue 
        WHERE ue.user_id = auth.uid() 
        AND ue.class_id = u.class_id
        AND ue.is_active = TRUE
      )
    )
  )
);

-- RLS Policy: Allow users to update their own invite codes
CREATE POLICY "Users can update their invite codes" ON public.invite_codes
FOR UPDATE USING (
  auth.uid() = created_by
);

-- RLS Policy: Allow admins to revoke any invite codes
CREATE POLICY "Admins can revoke any invite codes" ON public.invite_codes
FOR DELETE USING (
  EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin')
  OR auth.uid() = created_by
);
