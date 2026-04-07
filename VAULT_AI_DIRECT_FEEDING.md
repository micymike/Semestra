## Vault AI - Direct Document Feeding

### What Changed

**Before:**
- Used embeddings (which weren't working)
- Complex context management
- Slow initialization

**After:**
- Direct document text feeding to AI
- Similar to uniconnect-learningHub's `studyAssist` approach
- Instant context availability
- Works offline with cached documents

### How It Works

**1. Document Extraction**
```typescript
// Extract document context
const context = await extractDocumentContext({
  id: "doc-1",
  title: "Physics Notes",
  description: "Chapter 5: Thermodynamics",
  downloadUrl: "https://...",
  category: "NOTES",
});
```

**2. AI Query with Document**
```typescript
// Query AI with document context
const response = await queryVaultAI(
  "What is entropy?",
  documentContext,
  conversationHistory
);
```

**3. Prompt Structure**
```
You are a helpful AI study assistant...

Document Title: Physics Notes
Document Type: document

Document Content:
─────────────────────────────
[Full document text here]
─────────────────────────────

Previous conversation:
[Chat history]

Student Question: What is entropy?

Answer (reference the document):
```

### Key Features

1. **Direct Text Feeding**
   - No embeddings needed
   - Document text sent directly to AI
   - AI can reference specific sections

2. **Conversation Context**
   - Keeps last 5 messages
   - Maintains conversation continuity
   - AI remembers previous questions

3. **Document Types Supported**
   - PDF (via Google Docs embed)
   - Text files
   - Word documents (description)
   - Any document with URL

4. **Fallback Handling**
   - If PDF extraction fails, uses title + description
   - Works with cached documents
   - Graceful error messages

### API Reference

**queryVaultAI(question, documentContext, conversationHistory)**
```typescript
const response = await queryVaultAI(
  "Explain this concept",
  {
    title: "My Notes",
    content: "Full document text...",
    type: "document"
  },
  [
    { role: "user", content: "Previous question" },
    { role: "assistant", content: "Previous answer" }
  ]
);
```

**extractDocumentContext(resource)**
```typescript
const context = await extractDocumentContext({
  id: "doc-1",
  title: "Document Title",
  description: "Optional description",
  downloadUrl: "https://...",
  category: "NOTES"
});
```

**summarizeDocument(documentContext)**
```typescript
const summary = await summarizeDocument(documentContext);
// Returns: "2-3 sentence summary of document"
```

**extractKeyPoints(documentContext)**
```typescript
const points = await extractKeyPoints(documentContext);
// Returns: ["Point 1", "Point 2", "Point 3", ...]
```

### Usage in Vault Tab

```typescript
// In vault-tab.tsx
const handleChatWithAI = (resource: ResourceItem) => {
  setAiChatPdfUrl(resource.downloadUrl || "");
  setAiChatPdfTitle(resource.title);
  setShowAIChat(true);
};

// In VaultAIChatModal
useEffect(() => {
  if (visible && pdfUrl && pdfTitle) {
    const context = await extractDocumentContext({
      id: "current",
      title: pdfTitle,
      downloadUrl: pdfUrl,
      category: "document",
    });
    setDocumentContext(context);
  }
}, [visible, pdfUrl, pdfTitle]);

// Send message
const handleSend = async () => {
  const response = await queryVaultAI(
    userMessage,
    documentContext,
    conversationHistory
  );
  setMessages(prev => [...prev, { sender: "ai", text: response }]);
};
```

### Comparison with Embeddings

| Feature | Embeddings | Direct Feeding |
|---------|-----------|-----------------|
| Setup | Complex | Simple |
| Speed | Slow (generation) | Fast |
| Accuracy | Good for search | Excellent for Q&A |
| Offline | No | Yes (with cache) |
| Cost | Higher | Lower |
| Implementation | uniconnect-learningHub | This approach |

### Performance

**Expected times:**
- Document load: <500ms
- First question: 2-3 seconds
- Subsequent questions: 1-2 seconds
- PDF render: 1-2 seconds

**Limitations:**
- Large documents (>50KB) may be truncated
- PDF extraction requires backend for full text
- Works best with text-based documents

### Error Handling

**PDF extraction fails:**
- Falls back to title + description
- AI still responds with available context
- User sees graceful error message

**Network error:**
- Uses cached document if available
- Shows offline indicator
- Allows chat with cached content

**AI timeout:**
- Shows "Please try again" message
- Preserves chat history
- User can retry

### Future Enhancements

1. **Backend PDF extraction**
   - Full PDF text extraction
   - Better accuracy for complex documents

2. **Document chunking**
   - Split large documents
   - Send relevant chunks only

3. **Multi-document support**
   - Compare documents
   - Cross-reference content

4. **Document annotations**
   - Highlight relevant sections
   - Add notes to document

5. **Export chat**
   - Save conversation
   - Export as PDF

### Troubleshooting

**AI not responding:**
- Check document context is loaded
- Verify network connectivity
- Try rephrasing question

**PDF not loading:**
- Check URL is accessible
- Verify CORS headers
- Try direct PDF URL

**Chat lag:**
- Reduce message history
- Clear old messages
- Check device performance

### Related Files

- `vault-ai-service.ts` - AI query and document handling
- `vault-ai-chat-modal.tsx` - Chat UI component
- `vault-tab.tsx` - Main vault interface
- `ai-service.ts` - General AI service (for reference)

### Testing

**Test cases:**
1. Open document → Context loads
2. Ask question → AI responds with document reference
3. Multiple questions → Conversation continues
4. Clear chat → Messages cleared
5. Close modal → State reset
6. Offline → Uses cached document

### Notes

- Similar to uniconnect-learningHub's `studyAssist` endpoint
- Direct text feeding is more reliable than embeddings
- Works great for Q&A on specific documents
- No need for complex embedding infrastructure
