-- Make unit_id nullable for global class representative invites
-- This allows class rep invites to work without being tied to a specific unit

-- Drop the NOT NULL constraint on unit_id
ALTER TABLE public.invite_codes 
ALTER COLUMN unit_id DROP NOT NULL;

-- Add comment to clarify that unit_id can be null for global invites
COMMENT ON COLUMN public.invite_codes.unit_id IS 'Can be NULL for global class representative invites, or UUID for unit-specific invites';

-- Update existing RLS policy to handle NULL unit_id
DROP POLICY IF EXISTS "Users can create class rep invite codes" ON public.invite_codes;

CREATE POLICY "Users can create class rep invite codes" ON public.invite_codes
FOR INSERT WITH CHECK (
  auth.uid() = created_by
  AND (
    -- Admins can create any type of invite code
    EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin')
    OR EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'class_rep')
  )
  AND (
    -- For class rep invites, unit_id can be null (global)
    -- For regular invites, unit_id must be provided
    (is_class_rep = true AND unit_id IS NULL) OR (is_class_rep = false AND unit_id IS NOT NULL)
  )
);
