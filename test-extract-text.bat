@echo off
REM Test the extract-text function
set SUPABASE_URL=https://xhwpzcqgjfhimxhozzxj.supabase.co
set ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhod3B6Y3FnamZoaW14aG96enhqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzExNDQwNzAsImV4cCI6MjA4NjcyMDA3MH0.U6S4n5XDPjh8n3dkWCBTTV6IwH_ttyZlEyQLLJ5sMSg

echo Testing extract-text function...
curl -X POST "%SUPABASE_URL%/functions/v1/extract-text" ^
  -H "Content-Type: application/json" ^
  -H "apikey: %ANON_KEY%" ^
  -d "{\"fileId\": \"test-file-id\", \"maxChars\": 5000}"

echo.
echo Done.