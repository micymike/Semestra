@echo off
REM Test script for Supabase document embeddings
REM This script tests the process-embeddings edge function

REM Configuration - Update these with your actual values
set SUPABASE_URL=https://your-project.supabase.co
set SUPABASE_ANON_KEY=your-anon-key
set FILE_ID=test-file-123
set UNIT_ID=test-unit-456
set FILE_NAME=test-document.txt

REM Read the test document content
for /f "delims=" %%A in (test-document.txt) do (
    set "FILE_CONTENT=!FILE_CONTENT!%%A "
)

REM Escape special characters for JSON
setlocal enabledelayedexpansion
set "FILE_CONTENT=!FILE_CONTENT:"=\"!"

echo.
echo ========================================
echo Testing Supabase Document Embeddings
echo ========================================
echo.
echo Configuration:
echo - Supabase URL: %SUPABASE_URL%
echo - File ID: %FILE_ID%
echo - Unit ID: %UNIT_ID%
echo - File Name: %FILE_NAME%
echo.

REM Test 1: Call the process-embeddings function
echo [TEST 1] Calling process-embeddings function...
echo.

curl -X POST "%SUPABASE_URL%/functions/v1/process-embeddings" ^
  -H "Authorization: Bearer %SUPABASE_ANON_KEY%" ^
  -H "Content-Type: application/json" ^
  -d "{\"fileId\": \"%FILE_ID%\", \"text\": \"%FILE_CONTENT%\", \"unitId\": \"%UNIT_ID%\", \"fileName\": \"%FILE_NAME%\"}" ^
  -v

echo.
echo.
echo [TEST 1] Complete
echo.

REM Test 2: Check if embeddings were created
echo [TEST 2] Checking if embeddings were created...
echo.

curl -X GET "%SUPABASE_URL%/rest/v1/document_embeddings?file_id=eq.%FILE_ID%&select=*" ^
  -H "Authorization: Bearer %SUPABASE_ANON_KEY%" ^
  -H "Content-Type: application/json" ^
  -v

echo.
echo.
echo [TEST 2] Complete
echo.

REM Test 3: Check embedding job status
echo [TEST 3] Checking embedding job status...
echo.

curl -X GET "%SUPABASE_URL%/rest/v1/embedding_jobs?file_id=eq.%FILE_ID%&select=*" ^
  -H "Authorization: Bearer %SUPABASE_ANON_KEY%" ^
  -H "Content-Type: application/json" ^
  -v

echo.
echo.
echo ========================================
echo All tests completed
echo ========================================
echo.
echo Next steps:
echo 1. Check the Supabase dashboard for embedding_jobs table
echo 2. Verify document_embeddings table has entries for your file
echo 3. Check the function logs in Supabase for any errors
echo.
