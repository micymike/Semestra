-- Add extracted text columns to files table
-- This will be run once in Supabase SQL editor

ALTER TABLE public.files 
ADD COLUMN IF NOT EXISTS extracted_text TEXT,
ADD COLUMN IF NOT EXISTS extraction_status TEXT DEFAULT 'pending',
ADD COLUMN IF NOT EXISTS extraction_method TEXT,
ADD COLUMN IF NOT EXISTS extracted_char_count INTEGER DEFAULT 0;

-- Add index for faster lookups
CREATE INDEX IF NOT EXISTS idx_files_extraction_status ON public.files(extraction_status);

-- Add comment for documentation
COMMENT ON COLUMN public.files.extracted_text IS 'Clean text extracted from PDF by extract-text edge function';
COMMENT ON COLUMN public.files.extraction_status IS 'pending | processing | completed | failed';
COMMENT ON COLUMN public.files.extraction_method IS 'Method used for extraction: pdfjs | bt_et_fallback | manual';
COMMENT ON COLUMN public.files.extracted_char_count IS 'Character count of extracted text for validation';
