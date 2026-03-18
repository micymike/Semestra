-- Check the actual column names in the files table
SELECT column_name, data_type, is_nullable 
FROM information_schema.columns 
WHERE table_name = 'files' 
ORDER BY ordinal_position;
