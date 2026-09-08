-- Fix missing foreign key relationship for files.unit_id
-- This will resolve the "Could not find a relationship between 'files' and 'unit_id'" error

-- First, check if the units table exists and has the expected structure
-- If not, create it with basic structure
CREATE TABLE IF NOT EXISTS public.units (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  name text NOT NULL,
  class_id uuid NULL,
  course_id uuid NULL,
  created_at timestamp with time zone NULL DEFAULT now(),
  updated_at timestamp with time zone NULL DEFAULT now(),
  CONSTRAINT units_pkey PRIMARY KEY (id)
);

-- Add the missing foreign key constraint for unit_id
-- First, remove any existing constraint if it exists
ALTER TABLE public.files DROP CONSTRAINT IF EXISTS files_unit_id_fkey;

-- Add the proper foreign key constraint
ALTER TABLE public.files 
ADD CONSTRAINT files_unit_id_fkey 
FOREIGN KEY (unit_id) REFERENCES public.units (id) ON DELETE CASCADE;

-- Create index for better performance if it doesn't exist
CREATE INDEX IF NOT EXISTS idx_files_unit_id_fkey ON public.files USING btree (unit_id);

-- Update any NULL unit_id values to prevent constraint violations
-- This is a safety measure in case there are orphaned records
UPDATE public.files 
SET unit_id = NULL 
WHERE unit_id IS NOT NULL 
AND unit_id NOT IN (SELECT id FROM public.units);

-- Verify the constraint was added successfully
SELECT 
  tc.constraint_name, 
  tc.table_name, 
  kcu.column_name, 
  ccu.table_name AS foreign_table_name,
  ccu.column_name AS foreign_column_name 
FROM 
  information_schema.table_constraints AS tc 
  JOIN information_schema.key_column_usage AS kcu
    ON tc.constraint_name = kcu.constraint_name
    AND tc.table_schema = kcu.table_schema
  JOIN information_schema.constraint_column_usage AS ccu
    ON ccu.constraint_name = tc.constraint_name
    AND ccu.table_schema = tc.table_schema
WHERE tc.constraint_type = 'FOREIGN KEY' 
  AND tc.table_name='files'
  AND kcu.column_name = 'unit_id';