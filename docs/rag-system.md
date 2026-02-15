# RAG System Documentation

## Overview

The Semestra RAG (Retrieval-Augmented Generation) system provides intelligent document search and AI-powered Q&A capabilities for academic content. It processes uploaded documents, generates vector embeddings, and enables semantic search across course materials.

## Architecture

```
Document Upload → OCR Extraction → Text Chunking → Embedding Generation → Vector Storage → Semantic Search → AI Q&A
```

### Core Components

1. **Text Chunking Service** (`lib/text-chunking.ts`)
   - Intelligent document analysis and chunking
   - Academic paper structure recognition
   - Slide and note-specific processing
   - Overlap-based chunking for context preservation

2. **Embedding Service** (`lib/embedding-service.ts`)
   - Batch processing with retry logic
   - Azure OpenAI integration for embeddings
   - Job tracking and progress monitoring
   - Vector similarity search

3. **RAG API Endpoints** (`api/rag/`)
   - Document processing and ingestion
   - Semantic search with RAG responses
   - Job status monitoring
   - Search suggestions

4. **Vector Storage** (`database/rag-schema.sql`)
   - pgvector integration for similarity search
   - Hybrid search (vector + keyword)
   - Performance optimization indexes
   - Embedding job tracking

## Features

### Intelligent Text Chunking

- **Document Type Detection**: Automatically identifies academic papers, slides, notes, and other document types
- **Structure-Aware Processing**: Preserves section boundaries, bullet points, and slide transitions
- **Optimal Chunk Sizes**: 1000-character chunks with 100-character overlap for context
- **Metadata Enrichment**: Tracks word counts, sentence structure, and content features

### Vector Embeddings

- **Azure OpenAI Integration**: Uses `text-embedding-3-small` model for efficient embeddings
- **Batch Processing**: Handles multiple chunks simultaneously with rate limiting
- **Retry Logic**: Automatic retry with exponential backoff for failed requests
- **Progress Tracking**: Real-time job status and progress monitoring

### Semantic Search

- **Vector Similarity**: Cosine similarity search using pgvector
- **Hybrid Search**: Combines vector similarity with keyword matching
- **Unit Isolation**: Search restricted to specific course units
- **Relevance Scoring**: Confidence scores and result ranking

### RAG Q&A

- **Context-Aware Responses**: AI answers based on retrieved document chunks
- **Source Citation**: Automatic citation of source materials
- **Confidence Scoring**: Reliability assessment based on similarity scores
- **Academic Focus**: Tuned for educational content and tutoring

## API Endpoints

### Document Processing

```typescript
// Process document and generate embeddings
POST /api/rag/process-document
{
  fileId: string;
  extractedText?: string;
  forceReprocess?: boolean;
}

// Get processing status
GET /api/rag/process-document?jobId={jobId}
GET /api/rag/process-document?fileId={fileId}

// Cancel processing job
DELETE /api/rag/process-document?jobId={jobId}
```

### Semantic Search

```typescript
// Search documents with optional RAG
POST /api/rag/search
{
  query: string;
  unitId: string;
  limit?: number;
  threshold?: number;
  useRAG?: boolean;
  context?: string;
}

// Get search suggestions
GET /api/rag/search?unitId={unitId}&query={query}
GET /api/rag/search?unitId={unitId}
```

## Database Schema

### Core Tables

- **document_embeddings**: Stores text chunks and vector embeddings
- **embedding_jobs**: Tracks processing job status and progress
- **files**: Original file metadata (extended from Cloudinary integration)

### Key Functions

- **search_similar_chunks()**: Pure vector similarity search
- **hybrid_search()**: Combined vector + keyword search
- **get_embedding_statistics()**: Unit-level embedding analytics
- **cleanup_old_embeddings()**: Maintenance and cleanup operations

### Performance Indexes

- **IVFFlat Index**: Optimized for large-scale vector similarity search
- **Composite Indexes**: Fast unit and file-based queries
- **GIN Indexes**: Full-text search support

## Usage Examples

### Processing a New Document

```typescript
// Trigger processing after Cloudinary upload
await fetch('/api/rag/process-document', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    fileId: 'file_123',
    extractedText: 'Extracted OCR text...',
  }),
});

// Monitor progress
const job = await fetch(`/api/rag/process-document?jobId=${jobId}`);
console.log(`Progress: ${job.processedChunks}/${job.totalChunks}`);
```

### Semantic Search

```typescript
// Basic search
const searchResults = await fetch('/api/rag/search', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    query: 'machine learning algorithms',
    unitId: 'unit_456',
    limit: 10,
    threshold: 0.7,
  }),
});

// RAG-powered Q&A
const ragResponse = await fetch('/api/rag/search', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    query: 'Explain the difference between supervised and unsupervised learning',
    unitId: 'unit_456',
    useRAG: true,
    limit: 5,
  }),
});
```

## Configuration

### Environment Variables

```bash
# Azure OpenAI Configuration
AZURE_OPENAI_ENDPOINT="https://your-resource.openai.azure.com/"
AZURE_OPENAI_API_KEY="your-azure-openai-key"
AZURE_OPENAI_API_VERSION="2024-02-15-preview"
AZURE_OPENAI_DEPLOYMENT_NAME="gpt-4o-mini"
AZURE_OPENAI_EMBEDDING_DEPLOYMENT="text-embedding-3-small"

# Database Configuration
DATABASE_URL="postgresql://..."
```

### Chunking Parameters

```typescript
const chunkingOptions = {
  maxChunkSize: 1000,      // Maximum characters per chunk
  minChunkSize: 200,       // Minimum characters per chunk
  overlapSize: 100,        // Overlap between chunks
  respectParagraphs: true, // Preserve paragraph boundaries
  respectSentences: true,  // Preserve sentence boundaries
};
```

### Embedding Configuration

```typescript
const embeddingConfig = {
  batchSize: 10,           // Chunks processed simultaneously
  maxRetries: 3,           // Retry attempts for failed requests
  retryDelay: 1000,        // Delay between retries (ms)
  timeoutMs: 30000,        // Request timeout (ms)
};
```

## Performance Optimization

### Vector Index Tuning

```sql
-- Adjust IVFFlat index parameters for your dataset size
CREATE INDEX document_embeddings_embedding_cosine_idx 
ON document_embeddings 
USING ivfflat (embedding vector_cosine_ops) 
WITH (lists = 100); -- Adjust based on dataset size
```

### Batch Processing

- Process documents in batches to avoid rate limiting
- Use job queues for background processing
- Monitor embedding generation costs

### Search Optimization

- Use hybrid search for better relevance
- Adjust similarity thresholds based on use case
- Cache frequent search queries

## Monitoring and Maintenance

### Job Monitoring

```sql
-- View active embedding jobs
SELECT * FROM embedding_job_status 
WHERE status = 'processing' 
ORDER BY created_at DESC;

-- View job statistics
SELECT unit_id, status, COUNT(*) as job_count
FROM embedding_jobs 
GROUP BY unit_id, status;
```

### Performance Metrics

- **Processing Speed**: Chunks per second
- **Search Latency**: Query response time
- **Storage Usage**: Vector database size
- **Hit Rate**: Search result relevance

### Maintenance Tasks

```sql
-- Cleanup old embeddings (older than 1 year)
SELECT cleanup_old_embeddings('unit-uuid', 365);

-- Reindex for better performance
SELECT reindex_embeddings('unit-uuid');

-- Get storage statistics
SELECT * FROM get_embedding_statistics('unit-uuid');
```

## Security Considerations

### Data Isolation

- **Unit-Based Access**: Embeddings restricted to course units
- **User Permissions**: RLS policies for all operations
- **Search Scope**: Users can only search their enrolled units

### API Security

- **Authentication**: All endpoints require valid user context
- **Rate Limiting**: Prevent abuse of embedding generation
- **Input Validation**: Sanitize search queries and document text

## Troubleshooting

### Common Issues

1. **Embedding Generation Fails**
   - Check Azure OpenAI API key and endpoint
   - Verify deployment model names
   - Monitor rate limits and quotas

2. **Search Results Poor**
   - Adjust similarity thresholds
   - Reindex vector embeddings
   - Check text chunking quality

3. **Processing Jobs Stuck**
   - Monitor job status logs
   - Check database connectivity
   - Verify OCR text extraction

### Debug Commands

```sql
-- Check embedding job status
SELECT * FROM embedding_jobs WHERE file_id = 'file-uuid';

-- Test vector similarity
SELECT * FROM search_similar_chunks(
  query_vector, 
  'unit-uuid', 
  0.7, 
  10
);

-- View embedding statistics
SELECT * FROM get_embedding_statistics('unit-uuid');
```

## Future Enhancements

- **Advanced Chunking**: Hierarchical document structure analysis
- **Multi-Modal Search**: Include image and video content
- **Personalization**: User-specific search ranking
- **Real-time Updates**: Live embedding updates during file editing
- **Cross-Unit Search**: Limited cross-course content discovery
