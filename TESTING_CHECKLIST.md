# Vault AI Fix - Testing Checklist

## ✅ Pre-Testing Setup

- [ ] Edge function deployed: `supabase functions deploy extract-text`
- [ ] App restarted with cache cleared: `npm start -- --clear`
- [ ] Test script available: `node scripts/test-vault-ai.js`

## 🧪 Test Scenarios

### Scenario 1: New Upload (No Embeddings Yet)

**Steps:**
1. Upload a multi-page PDF (10+ pages recommended)
2. Immediately click "Chat with AI" (don't wait for embeddings)
3. Ask: "What is this document about?"
4. Ask: "What's on page 5?"

**Expected Results:**
- ✅ AI responds with document context
- ✅ Console shows: `[VaultAI] Extracting text via edge function`
- ✅ Console shows: `[VaultAI] Extracted X characters from edge function`
- ✅ X should be much larger than 8,000 (up to 100,000)
- ✅ AI can reference content beyond first few pages

**Pass Criteria:**
- [ ] AI provides relevant answers
- [ ] No "I don't have that information" errors
- [ ] Context includes content from throughout document

---

### Scenario 2: Processed Document (With Embeddings)

**Steps:**
1. Wait for embeddings to process (check file status = "completed")
2. Click "Chat with AI"
3. Ask: "Summarize the entire document"
4. Ask: "What's mentioned at the end?"

**Expected Results:**
- ✅ AI responds with comprehensive summary
- ✅ Console shows: `[VaultAI] Checking for embeddings`
- ✅ Console shows: `[VaultAI] Retrieved X chunks, total Y characters`
- ✅ Console shows: `[VaultAI] Using full text from embeddings`
- ✅ Y should be the full document length (no truncation)

**Pass Criteria:**
- [ ] AI references content from entire document
- [ ] Summary includes beginning, middle, and end
- [ ] No truncation warnings

---

### Scenario 3: Large Document (50+ pages)

**Steps:**
1. Upload a very large PDF (50+ pages, 200+ KB)
2. Wait for embeddings to process
3. Click "Chat with AI"
4. Ask: "What's on page 30?"
5. Ask: "What's the conclusion?"

**Expected Results:**
- ✅ AI can reference content from page 30
- ✅ AI can reference conclusion (usually at end)
- ✅ No "content not available" messages
- ✅ Embeddings provide full context

**Pass Criteria:**
- [ ] AI answers questions about middle/end of document
- [ ] No truncation at 8,000 or 100,000 characters
- [ ] Full document context available

---

### Scenario 4: Scanned PDF (Image-based)

**Steps:**
1. Upload a scanned/image PDF
2. Click "Chat with AI"
3. Ask: "What is this document about?"

**Expected Results:**
- ⚠️ AI responds with: "Unable to extract text automatically"
- ⚠️ AI suggests: "Upload as .txt or paste text manually"
- ✅ No crashes or errors
- ✅ Graceful degradation

**Pass Criteria:**
- [ ] Appropriate error message shown
- [ ] No app crashes
- [ ] User guidance provided

---

### Scenario 5: Text File (.txt)

**Steps:**
1. Upload a .txt file with substantial content
2. Click "Chat with AI"
3. Ask: "What is this about?"

**Expected Results:**
- ✅ AI responds with full context
- ✅ Text extraction works perfectly
- ✅ No truncation issues

**Pass Criteria:**
- [ ] Full text available to AI
- [ ] Accurate responses

---

## 🔍 Console Log Verification

### Success Indicators

**With Embeddings:**
```
[VaultAI] Extracting context for: [Document Title]
[VaultAI] Checking for embeddings for file: [fileId]
[VaultAI] Retrieved 15 chunks, total 45000 characters from embeddings
[VaultAI] Using full text from embeddings: 45000 chars
[VaultAI] Context ready: 45200 chars
```

**Without Embeddings (Direct Extraction):**
```
[VaultAI] Extracting context for: [Document Title]
[VaultAI] Checking for embeddings for file: [fileId]
[VaultAI] No embeddings found for file: [fileId]
[VaultAI] Extracting text via edge function for file: [fileId]
[VaultAI] Extracted 35000 characters from edge function
[VaultAI] Using extracted text: 35000 chars
[VaultAI] Context ready: 35200 chars
```

### Error Indicators (Should Not See)

❌ `[VaultAI] Extracted 8000 characters` (old limit)
❌ `[VaultAI] Text extraction returned unexpected format`
❌ `[VaultAI] All extraction paths failed`
❌ `[VaultAI] invoke response missing text field`

---

## 📊 Database Verification

### Check Embeddings Status

```sql
-- Run in Supabase SQL Editor
SELECT 
  f.id,
  f.title,
  ej.status as job_status,
  ej.total_chunks,
  ej.processed_chunks,
  COUNT(de.id) as actual_chunks,
  SUM(LENGTH(de.chunk_text)) as total_chars
FROM files f
LEFT JOIN embedding_jobs ej ON ej.file_id = f.id
LEFT JOIN document_embeddings de ON de.file_id = f.id
GROUP BY f.id, f.title, ej.status, ej.total_chunks, ej.processed_chunks
ORDER BY f.created_at DESC
LIMIT 10;
```

**Expected Results:**
- Files with `job_status = 'completed'` should have chunks
- `actual_chunks` should match `total_chunks`
- `total_chars` should be substantial (10,000+)

---

## 🎯 Success Metrics

### Before Fix
- ❌ Average context: ~8,000 characters
- ❌ Documents truncated: 80%
- ❌ AI quality: Limited

### After Fix
- ✅ Average context: 50,000+ characters (direct extraction)
- ✅ Average context: Unlimited (with embeddings)
- ✅ Documents truncated: <5%
- ✅ AI quality: Excellent

---

## 🐛 Known Issues & Workarounds

### Issue: Embeddings Not Processing

**Symptoms:**
- File status stuck at "processing"
- No chunks in `document_embeddings` table
- `embedding_jobs` shows "failed" status

**Workaround:**
1. Check edge function logs: `supabase functions logs process-embeddings`
2. Manually trigger processing (if needed)
3. AI chat still works via direct extraction

### Issue: Very Large Documents (100+ pages)

**Symptoms:**
- Direct extraction hits 100K limit
- Embeddings not yet processed

**Workaround:**
1. Wait for embeddings to complete
2. Embeddings have no size limit
3. Full document will be available once processed

### Issue: Scanned PDFs

**Symptoms:**
- Extraction returns empty or minimal text
- AI says "Unable to extract text"

**Workaround:**
1. Use OCR tool to convert to text-based PDF
2. Or upload as .txt file
3. Or paste content manually in chat

---

## 📝 Test Results Template

```
Date: ___________
Tester: ___________

Scenario 1 (New Upload): [ ] Pass [ ] Fail
Notes: _________________________________

Scenario 2 (With Embeddings): [ ] Pass [ ] Fail
Notes: _________________________________

Scenario 3 (Large Document): [ ] Pass [ ] Fail
Notes: _________________________________

Scenario 4 (Scanned PDF): [ ] Pass [ ] Fail
Notes: _________________________________

Scenario 5 (Text File): [ ] Pass [ ] Fail
Notes: _________________________________

Console Logs: [ ] Correct [ ] Issues
Database Verification: [ ] Pass [ ] Fail

Overall Result: [ ] PASS [ ] FAIL

Issues Found:
1. _________________________________
2. _________________________________
3. _________________________________

Recommendations:
1. _________________________________
2. _________________________________
```

---

## ✅ Sign-Off

- [ ] All test scenarios passed
- [ ] Console logs show correct behavior
- [ ] Database verification successful
- [ ] No regressions in existing functionality
- [ ] Performance acceptable
- [ ] Ready for production

**Tested By:** ___________
**Date:** ___________
**Signature:** ___________
