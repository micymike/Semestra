-- Fix invite codes schema to use class_id instead of unit_id
-- First, drop all RLS policies that reference unit_id
DROP POLICY IF EXISTS "Users can create class rep invite codes" ON public.invite_codes;
DROP POLICY IF EXISTS "Class reps can create invite codes" ON public.invite_codes;
DROP POLICY IF EXISTS "Users can view invite codes" ON public.invite_codes;
DROP POLICY IF EXISTS "Users can update their invite codes" ON public.invite_codes;
DROP POLICY IF EXISTS "Admins can revoke any invite codes" ON public.invite_codes;
DROP POLICY IF EXISTS "Authenticated users can read invite codes" ON public.invite_codes;
DROP POLICY IF EXISTS "Creators can update invite codes" ON public.invite_codes;
DROP POLICY IF EXISTS "Creators or admins can delete invite codes" ON public.invite_codes;

-- Now safely drop the unit_id column
ALTER TABLE public.invite_codes
  DROP COLUMN IF EXISTS unit_id,
  ADD COLUMN IF NOT EXISTS class_id uuid REFERENCES public.classes(id),
  ALTER COLUMN expires_at SET DEFAULT null;

-- Recreate simplified RLS policies for class-based system
CREATE POLICY "Users can create class rep invite codes" ON public.invite_codes
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = created_by AND 
    is_class_rep = true AND
    class_id IS NULL
  );

CREATE POLICY "Users can create class invite codes" ON public.invite_codes
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = created_by AND 
    is_class_rep = false AND
    class_id IS NOT NULL
  );

CREATE POLICY "Users can view their invite codes" ON public.invite_codes
  FOR SELECT
  TO authenticated
  USING (
    auth.uid() = created_by
  );

CREATE POLICY "Users can update their invite codes" ON public.invite_codes
  FOR UPDATE
  TO authenticated
  USING (
    auth.uid() = created_by
  );

CREATE POLICY "Admins can manage any invite codes" ON public.invite_codes
  FOR ALL
  TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin')
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin')
  );
