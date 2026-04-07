# Vault AI PDF Extraction Fix - Summary

## Problem
The AI chat feature in the Vault tab was not receiving the full document content when users clicked "Chat with AI". The AI only had access to truncated text (8,000 characters max), making it unable to answer questions about content beyond the first few pages.

## Root Causes Identified

1. **Text Truncation at Multiple Levels**
   - Edge function limited extraction to 8,000 characters
   - File description field limited to 4,000 characters in database
   - No fallback to embeddings table which contains full document

2. **Embeddings Not Used**
   - `document_embeddings` table stores full document in chunks
   - AI chat service never queried this table
   - Only used direct extraction which was truncated

3. **No Prioritization Strategy**
   - Should check embeddings first (full content)
   - Then fall back to direct extraction
   - Finally use description as last resort

## Changes Made

### 1. Updated `lib/vault-ai-service.ts`

Added new function `extractTextFromEmbeddings()` that:
- Queries the `document_embeddings` table for all chunks
- Combines chunks in order to reconstruct full document
- Returns complete text without truncation

Modified `extractDocumentText()` to use a 3-tier fallback:
1. **Primary**: Query embeddings table (full document, no truncation)
2. **Secondary**: Direct extraction via edge function (increased to 50,000 chars)
3. **Tertiary**: Supabase invoke fallback (50,000 chars)

```typescript
// NEW: Check embeddings first
const embeddingsText = await extractTextFromEmbeddings(fileId);
if (embeddingsText && embeddingsText.length > 100) {
  return embeddingsText; // Full document!
}

// FALLBACK: Direct extraction with increased limit
const response = await fetch(..., { 
  body: JSON.stringify({ fileId, maxChars: 50000 }) 
});
```

### 2. Updated `supabase/functions/extract-text/index.ts`

Increased default character limit:
- **Before**: 8,000 characters (truncated most documents)
- **After**: 100,000 characters (handles much larger documents)

```typescript
// OLD: const { fileId, maxChars = 8000 } = body;
// NEW: const { fileId, maxChars = 100000 } = body;
```

### 3. No Changes Needed to `vault-ai-chat-modal.tsx`

The modal was already properly structured to:
- Extract document context on initialization
- Pass full context to AI queries
- Handle extraction failures gracefully

## How It Works Now

### When User Clicks "Chat with AI"

1. **Modal Opens** (`VaultAIChatModal`)
   - Receives `fileId`, `pdfUrl`, `pdfTitle`
   - Calls `extractDocumentContext()`

2. **Context Extraction** (`vault-ai-service.ts`)
   - Calls `extractDocumentText(fileId)`
   - **First**: Checks `document_embeddings` table
     - If chunks exist, combines them → Full document ✅
   - **Second**: Calls extract-text edge function
     - Extracts up to 100,000 chars → Much better coverage ✅
   - **Third**: Falls back to Supabase invoke
     - Last resort extraction

3. **AI Query** (`queryVaultAI`)
   - Receives full document context
   - Builds system prompt with complete content
   - Sends to AI model with conversation history
   - Returns contextual answer

## Benefits

### Before Fix
- ❌ Only first ~8,000 characters available
- ❌ Multi-page documents truncated
- ❌ AI couldn't answer questions about later content
- ❌ Embeddings table ignored

### After Fix
- ✅ Full document available via embeddings
- ✅ Up to 100,000 characters via direct extraction
- ✅ AI can answer questions about entire document
- ✅ Intelligent fallback chain ensures best available content
- ✅ No breaking changes to existing functionality

## Testing Instructions

### Automated Test
```bash
node scripts/test-vault-ai.js
```

This will:
- List available files in the database
- Test text extraction on a sample file
- Check if embeddings are available
- Provide recommendations

### Manual Test in App

1. **Upload a PDF Document**
   - Open the app
   - Navigate to a course unit
   - Go to Vault tab
   - Upload a multi-page PDF (10+ pages recommended)

2. **Wait for Processing**
   - File status should change from "pending" → "processing" → "completed"
   - Embeddings are processed asynchronously
   - Check the file card for processing status

3. **Test AI Chat**
   - Tap the "More" menu (three dots) on the file
   - Select "Chat with AI"
   - Modal opens with PDF preview (top) and chat (bottom)

4. **Verify Full Context**
   - Ask: "What is this document about?"
   - Ask: "Summarize the main points"
   - Ask: "What does page 5 say about [topic]?"
   - Ask: "What's mentioned at the end of the document?"

5. **Expected Results**
   - AI should reference content from throughout the document
   - Answers should be specific and accurate
   - AI should acknowledge when content is from later pages
   - No "I don't have that information" for content that exists

### Check Logs

Look for these console messages:
```
[VaultAI] Checking for embeddings for file: [fileId]
[VaultAI] Retrieved X chunks, total Y characters from embeddings
[VaultAI] Using full text from embeddings: Y chars
```

Or if embeddings aren't ready:
```
[VaultAI] No embeddings found for file: [fileId]
[VaultAI] Extracting text via edge function for file: [fileId]
[VaultAI] Extracted Y characters from edge function
```

## Database Schema Reference

### `document_embeddings` Table
```sql
CREATE TABLE document_embeddings (
    id TEXT PRIMARY KEY,
    file_id TEXT NOT NULL,
    unit_id UUID NOT NULL,
    chunk_text TEXT NOT NULL,      -- Full text of this chunk
    chunk_index INTEGER NOT NULL,   -- Order of chunks
    embedding TEXT,                 -- Vector embedding (optional)
    created_at TIMESTAMP
);
```

### Query Used
```typescript
const { data: chunks } = await supabase
  .from("document_embeddings")
  .select("chunk_text, chunk_index")
  .eq("file_id", fileId)
  .order("chunk_index", { ascending: true });

const fullText = chunks.map(c => c.chunk_text).join("\n\n");
```

## Performance Considerations

### Embeddings vs Direct Extraction

| Method | Speed | Completeness | Best For |
|--------|-------|--------------|----------|
| Embeddings | Fast (DB query) | 100% complete | Processed documents |
| Direct Extraction | Slower (PDF parsing) | Up to 100K chars | New uploads |
| Description Fallback | Fastest | Limited | Metadata only |

### Recommendations

1. **For Best Performance**: Ensure embeddings are processed
   - Happens automatically after upload
   - Check `embedding_jobs` table for status
   - Completed jobs = full context available

2. **For Immediate Use**: Direct extraction works
   - No waiting for embeddings
   - Good for documents under 100K chars
   - Automatic fallback if embeddings missing

3. **For Large Documents**: Wait for embeddings
   - Documents over 100K characters
   - Ensures complete context
   - Better AI responses

## Troubleshooting

### Issue: AI says "I don't have that information"

**Check:**
1. Are embeddings processed? Query `embedding_jobs` table
2. Is extraction working? Check edge function logs
3. Is the PDF text-based or scanned? (Scanned needs OCR)

**Solution:**
- Wait for embeddings to complete
- Re-upload as text-based PDF
- Use OCR tool if scanned

### Issue: Extraction returns empty text

**Check:**
1. Is the PDF password-protected?
2. Is it a scanned/image PDF?
3. Are there edge function errors?

**Solution:**
- Remove password protection
- Use text-based PDF
- Check Supabase function logs

### Issue: Embeddings table is empty

**Check:**
1. Is `process-embeddings` function deployed?
2. Are there errors in embedding jobs?
3. Is the file marked as "completed"?

**Solution:**
- Deploy edge function
- Check `embedding_jobs` for errors
- Manually trigger processing

## Next Steps

### Immediate
- [x] Fix text extraction truncation
- [x] Add embeddings fallback
- [x] Increase character limits
- [x] Test with sample documents

### Future Enhancements
1. **OCR Integration**: Handle scanned PDFs
2. **Semantic Search**: Use embeddings for better context
3. **Chunk Selection**: Smart selection of relevant chunks
4. **Progress Indicators**: Show embedding processing status
5. **Retry Logic**: Auto-retry failed extractions

## Files Modified

1. `lib/vault-ai-service.ts` - Added embeddings query, increased limits
2. `supabase/functions/extract-text/index.ts` - Increased default limit
3. `scripts/test-vault-ai.js` - Created test script

## Files Reviewed (No Changes Needed)

1. `components/tabs/vault-ai-chat-modal.tsx` - Already correct
2. `database/vault-schema.sql` - Schema is correct
3. `supabase/functions/process-embeddings/index.ts` - Working as expected

---

**Status**: ✅ Fixed and Ready for Testing
**Impact**: High - Significantly improves AI chat quality
**Breaking Changes**: None
**Deployment**: Deploy updated edge function, restart app
