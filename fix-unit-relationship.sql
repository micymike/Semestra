-- Add the missing foreign key constraint for unit_id in files table
ALTER TABLE public.files 
ADD CONSTRAINT files_unit_id_fkey 
FOREIGN KEY (unit_id) REFERENCES public.units (id) ON DELETE CASCADE;
