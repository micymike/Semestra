# Vault AI Fix - Quick Start Guide

## 🎯 What Was Fixed

The AI chat in the Vault tab now receives the **full document content** instead of just the first 8,000 characters.

## 🚀 Quick Deploy

```bash
# 1. Deploy edge function
supabase functions deploy extract-text

# 2. Restart app
npm start -- --clear

# 3. Test
node scripts/test-vault-ai.js
```

## ✅ How to Verify It Works

### In the App:
1. Upload a multi-page PDF (10+ pages)
2. Click "Chat with AI"
3. Ask: "What's on page 5?" or "Summarize the entire document"
4. AI should reference content from throughout the document ✅

### In Console:
Look for these logs:
```
[VaultAI] Retrieved X chunks, total Y characters from embeddings
[VaultAI] Using full text from embeddings: Y chars
```

Or:
```
[VaultAI] Extracted X characters from edge function
```

Where X should be much larger than 8,000 (up to 100,000 or unlimited with embeddings).

## 📊 What Changed

### Files Modified:
1. `lib/vault-ai-service.ts` - Added embeddings query, increased limits
2. `supabase/functions/extract-text/index.ts` - Increased default limit to 100K

### How It Works Now:
1. **First**: Check `document_embeddings` table → Full document, no truncation ✅
2. **Second**: Direct extraction → Up to 100K characters ✅
3. **Third**: Fallback → Last resort ✅

## 🎓 For Users

### Before:
- ❌ AI only knew first ~8,000 characters
- ❌ Couldn't answer questions about later pages
- ❌ Limited context

### After:
- ✅ AI knows entire document
- ✅ Can answer questions about any page
- ✅ Full context available

## 🔧 Troubleshooting

### AI still says "I don't have that information"

**Check:**
1. Is the PDF text-based? (Not scanned/image)
2. Are embeddings processed? (Check file status)
3. Check console logs for extraction errors

**Solution:**
- Wait for embeddings to complete
- Or re-upload as text-based PDF

### Embeddings not processing

**Check:**
```sql
SELECT * FROM embedding_jobs 
WHERE status = 'failed' 
ORDER BY created_at DESC;
```

**Solution:**
- Check `process-embeddings` function logs
- Verify edge function is deployed

## 📚 Documentation

- `VAULT_AI_FIX_SUMMARY.md` - Detailed technical explanation
- `DEPLOYMENT_GUIDE.md` - Step-by-step deployment
- `TESTING_CHECKLIST.md` - Comprehensive testing guide
- `scripts/test-vault-ai.js` - Automated test script

## 🎉 Success Criteria

- [x] Edge function deployed
- [x] TypeScript compiles without errors
- [x] Test script runs successfully
- [ ] Manual testing completed
- [ ] Users can chat with full documents

## 💡 Quick Tips

1. **For best results**: Wait for embeddings to process (full document)
2. **For immediate use**: Direct extraction works (up to 100K chars)
3. **For scanned PDFs**: Use OCR or upload as .txt

## 🆘 Need Help?

1. Check console logs for error messages
2. Run test script: `node scripts/test-vault-ai.js`
3. Verify edge function: `supabase functions logs extract-text`
4. Check database: Query `document_embeddings` table

---

**Status**: ✅ Ready for Testing
**Impact**: High - Significantly improves AI chat
**Risk**: Low - Backward compatible
**Rollback**: Simple - Redeploy previous version
