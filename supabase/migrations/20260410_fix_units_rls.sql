-- Fix RLS policies for units table
-- Run this in Supabase SQL Editor

-- First, disable RLS temporarily to allow operations
ALTER TABLE units DISABLE ROW LEVEL SECURITY;

-- Drop existing policies if they exist
DROP POLICY IF EXISTS "Users can view units" ON units;
DROP POLICY IF EXISTS "Users can insert units" ON units;
DROP POLICY IF EXISTS "Users can update units" ON units;
DROP POLICY IF EXISTS "Users can delete units" ON units;

-- Re-enable RLS
ALTER TABLE units ENABLE ROW LEVEL SECURITY;

-- Create simple RLS policies for units table
CREATE POLICY "Enable read access for all authenticated users" ON units
    FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "Enable insert for all authenticated users" ON units
    FOR INSERT WITH CHECK (auth.role() = 'authenticated');

CREATE POLICY "Enable update for all authenticated users" ON units
    FOR UPDATE USING (auth.role() = 'authenticated');

CREATE POLICY "Enable delete for all authenticated users" ON units
    FOR DELETE USING (auth.role() = 'authenticated');

-- Grant necessary permissions
GRANT SELECT, INSERT, UPDATE, DELETE ON units TO authenticated;
