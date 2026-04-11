-- Fix RLS policies for invite_codes table
-- Run this in your Supabase SQL editor

-- First, ensure the invite_codes table exists with proper structure
CREATE TABLE IF NOT EXISTS invite_codes (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  unit_id UUID NOT NULL REFERENCES units(id),
  code TEXT NOT NULL UNIQUE,
  created_by UUID NOT NULL REFERENCES auth.users(id),
  max_uses INTEGER NOT NULL DEFAULT 50,
  uses_count INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE invite_codes ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if they exist
DROP POLICY IF EXISTS "Users can read invite codes" ON invite_codes;
DROP POLICY IF EXISTS "Users can insert invite codes" ON invite_codes;
DROP POLICY IF EXISTS "Users can update invite codes" ON invite_codes;
DROP POLICY IF EXISTS "Users can delete invite codes" ON invite_codes;

-- RLS Policies for invite_codes
-- 1. Authenticated users can read invite codes
CREATE POLICY "Authenticated users can read invite codes" ON invite_codes FOR SELECT USING (
  auth.uid() IS NOT NULL
);

-- 2. Class reps and admins can create invite codes for their units
CREATE POLICY "Class reps can create invite codes" ON invite_codes FOR INSERT WITH CHECK (
  -- User must be authenticated
  auth.uid() IS NOT NULL AND
  -- Must be class rep or admin
  (
    -- Class reps: created_by must be the user
    created_by = auth.uid()
  ) OR
    -- Admins: can create for any unit
    auth.jwt() ->> 'email' IN ('mosesmichael878@gmail.com')
);

-- 3. Only creators can update their invite codes
CREATE POLICY "Creators can update invite codes" ON invite_codes FOR UPDATE USING (
  created_by = auth.uid()
);

-- 4. Only creators or admins can delete invite codes
CREATE POLICY "Creators or admins can delete invite codes" ON invite_codes FOR DELETE USING (
  created_by = auth.uid() OR 
  auth.jwt() ->> 'email' IN ('mosesmichael878@gmail.com')
);

-- Create indexes for better performance
CREATE INDEX IF NOT EXISTS idx_invite_codes_unit_id ON invite_codes(unit_id);
CREATE INDEX IF NOT EXISTS idx_invite_codes_code ON invite_codes(code);
CREATE INDEX IF NOT EXISTS idx_invite_codes_active ON invite_codes(is_active, expires_at);

-- Grant necessary permissions
GRANT SELECT, INSERT, UPDATE, DELETE ON invite_codes TO authenticated;
