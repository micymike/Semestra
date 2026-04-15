-- Fix RLS policy for invite codes to allow redemption
-- The current policy blocks users from viewing/redeeming class rep invite codes
-- because class_rep codes have class_id = null

-- Drop existing restrictive policy
DROP POLICY IF EXISTS "Users can view invite codes" ON public.invite_codes;

-- Create new policy that allows users to view/redeem invite codes
CREATE POLICY "Users can view invite codes" ON public.invite_codes
FOR SELECT USING (
  -- Users can view codes they created
  auth.uid() = created_by
  OR
  -- Users can view codes for their enrolled classes
  EXISTS (
    SELECT 1 FROM public.class_enrollments ce 
    WHERE ce.user_id = auth.uid() 
    AND ce.is_active = TRUE
    AND ce.class_id = invite_codes.class_id
  )
  OR
  -- Users can view class rep invite codes (global codes with class_id = null)
  (invite_codes.is_class_rep = TRUE AND invite_codes.class_id IS NULL AND invite_codes.is_active = TRUE)
);

-- Also allow users to update invite codes when redeeming them
CREATE POLICY "Users can redeem invite codes" ON public.invite_codes
FOR UPDATE USING (
  -- Users can update codes they created
  auth.uid() = created_by
  OR
  -- Users can update codes when redeeming (incrementing uses_count)
  (invite_codes.is_active = TRUE)
)
WITH CHECK (
  -- Only allow incrementing uses_count during redemption
  uses_count = (SELECT uses_count FROM public.invite_codes WHERE id = invite_codes.id) + 1
  AND
  -- Don't allow changing other fields during redemption
  created_by = (SELECT created_by FROM public.invite_codes WHERE id = invite_codes.id)
  AND
  code = (SELECT code FROM public.invite_codes WHERE id = invite_codes.id)
  AND
  class_id = (SELECT class_id FROM public.invite_codes WHERE id = invite_codes.id)
  AND
  is_class_rep = (SELECT is_class_rep FROM public.invite_codes WHERE id = invite_codes.id)
  AND
  expires_at = (SELECT expires_at FROM public.invite_codes WHERE id = invite_codes.id)
  AND
  is_active = (SELECT is_active FROM public.invite_codes WHERE id = invite_codes.id)
);
