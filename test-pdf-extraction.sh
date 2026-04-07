#!/bin/bash

# Test script for PDF extraction using curl
# Tests the extract-text edge function with a sample file ID

echo "🧪 Testing PDF Extraction Edge Function"
echo "=========================================="

# Your Supabase project details
SUPABASE_URL="https://xhwpzcqgjfhimxhozzxj.supabase.co"
SUPABASE_ANON_KEY="YOUR_ANON_KEY_HERE"  # Replace with your actual anon key
FUNCTION_URL="$SUPABASE_URL/functions/v1/extract-text"

# Test file ID (replace with an actual file ID from your database)
TEST_FILE_ID="file_1775312073273_83h9lc4ib"

echo "📋 Test Configuration:"
echo "   Function URL: $FUNCTION_URL"
echo "   Test File ID: $TEST_FILE_ID"
echo ""

# Test the extraction
echo "🚀 Sending extraction request..."
echo ""

curl -X POST "$FUNCTION_URL" \
  -H "Authorization: Bearer $SUPABASE_ANON_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "fileId": "'$TEST_FILE_ID'",
    "maxChars": 50000
  }' | jq '.'

echo ""
echo "✅ Test completed!"
echo ""
echo "📊 Expected Response Structure:"
echo "{"
echo "  \"fileId\": \"string\","
echo "  \"fileName\": \"string\","
echo "  \"text\": \"extracted text content...\","
echo "  \"charCount\": number,"
echo "  \"method\": \"pdf-parse\""
echo "}"
echo ""
echo "🔍 Check Supabase Dashboard for function logs if extraction fails"
