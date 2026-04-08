# File Extraction & Embedding Service

A NestJS-based microservice for extracting text from documents and generating embeddings for semantic search.

## Features

- **Multi-format Support**: PDF, DOCX, PPTX, TXT files
- **Text Extraction**: Advanced text extraction with cleaning and chunking
- **AI Embeddings**: Support for OpenAI and Google AI embedding models
- **Supabase Integration**: Direct integration with your Supabase database
- **RESTful API**: Clean API endpoints for file processing
- **Batch Processing**: Handle multiple files efficiently
- **Health Monitoring**: Built-in health checks and monitoring

## Quick Start

### 1. Environment Setup

Copy the `.env` file and configure your API keys:

```bash
cp .env.example .env
```

Required environment variables:
- `SUPABASE_URL`: Your Supabase project URL
- `SUPABASE_SERVICE_ROLE_KEY`: Supabase service role key
- `GOOGLE_AI_API_KEY`: Google AI API key (optional)
- `OPENAI_API_KEY`: OpenAI API key (optional)

### 2. Install Dependencies

```bash
npm install
```

### 3. Run Development Server

```bash
npm run start:dev
```

The service will be available at `http://localhost:3001`

### 4. API Documentation

Visit `http://localhost:3001/api` for Swagger documentation.

## Docker Deployment

### Build and Run

```bash
docker-compose up -d
```

### Production Deployment

```bash
docker build -t file-extraction-service .
docker run -p 3001:3001 --env-file .env file-extraction-service
```

## API Endpoints

### File Processing

#### Process File
```http
POST /file-extraction/process
Content-Type: application/json

{
  "fileId": "file_123",
  "fileName": "document.pdf",
  "fileUrl": "https://example.com/document.pdf",
  "unitId": "unit_456",
  "mimeType": "application/pdf"
}
```

#### Reprocess File
```http
POST /file-extraction/reprocess/{fileId}
```

### Embeddings

#### Generate Single Embedding
```http
POST /embeddings/generate
Content-Type: application/json

{
  "text": "Your text here",
  "provider": "openai"
}
```

#### Generate Batch Embeddings
```http
POST /embeddings/generate-batch
Content-Type: application/json

{
  "texts": ["Text 1", "Text 2", "Text 3"],
  "provider": "openai"
}
```

#### Calculate Similarity
```http
GET /embeddings/similarity?embedding1=0.1,0.2,0.3&embedding2=0.4,0.5,0.6
```

### Health Check
```http
GET /file-extraction/health
```

## Integration with React Native App

### 1. Add Environment Variable

Add to your `.env` file:
```
EXPO_PUBLIC_FILE_EXTRACTION_URL=http://localhost:3001
```

### 2. Use the Integration Service

```typescript
import { fileExtractionService, uploadFileWithExtraction } from '@/lib/file-extraction-service';

// Process a file after upload
const result = await fileExtractionService.processFile({
  fileId: 'file_123',
  fileName: 'document.pdf',
  fileUrl: 'https://example.com/document.pdf',
  unitId: 'unit_456',
  mimeType: 'application/pdf',
});

// Or use the enhanced upload function
const uploadResult = await uploadFileWithExtraction(
  fileUri,
  {
    unitId: 'unit_456',
    fileName: 'document.pdf',
    fileType: 'application/pdf',
    fileSize: 1024000,
  },
  (progress) => console.log(`Progress: ${progress}%`)
);
```

### 3. Update Your Upload Logic

Replace your existing upload function in `vault-tab.tsx`:

```typescript
// Replace the selfContainedFastUpload function with:
import { uploadFileWithExtraction } from '@/lib/file-extraction-service';

const handleAddResource = async () => {
  if (!selectedFile || selectedFile.canceled) {
    Alert.alert("Error", "Please select a file first");
    return;
  }
  
  setIsUploading(true);
  setUploadProgress(0);
  
  try {
    const fileAsset = selectedFile.assets[0];
    const result = await uploadFileWithExtraction(
      fileAsset.uri,
      {
        unitId,
        fileName: newTitle.trim() || fileAsset.name,
        fileType: fileAsset.mimeType || "application/pdf",
        fileSize: fileAsset.size,
        description: newDescription,
        category: newCategory,
      },
      (progress) => setUploadProgress(progress),
    );
    
    if (result.error) throw new Error(result.error);
    
    // Handle success
    setShowAddModal(false);
    Alert.alert("Success", "Resource uploaded and processed successfully!");
    fetchResources(true);
    
  } catch (error) {
    console.error('Upload error:', error);
    Alert.alert("Error", "Upload failed. Please try again.");
  } finally {
    setIsUploading(false);
    setUploadProgress(0);
  }
};
```

## Database Schema

The service expects these tables in your Supabase database:

### file_embeddings
```sql
CREATE TABLE file_embeddings (
  id TEXT PRIMARY KEY,
  file_id TEXT NOT NULL,
  unit_id TEXT NOT NULL,
  chunk_text TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  embedding VECTOR(1536), -- Adjust dimensions based on your model
  metadata JSONB,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
```

### embedding_jobs
```sql
CREATE TABLE embedding_jobs (
  id TEXT PRIMARY KEY,
  file_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  total_chunks INTEGER NOT NULL DEFAULT 0,
  processed_chunks INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
```

## Configuration

### Chunk Settings
- `CHUNK_SIZE`: Size of text chunks (default: 1000)
- `CHUNK_OVERLAP`: Overlap between chunks (default: 200)

### AI Providers
- **OpenAI**: Requires `OPENAI_API_KEY`
- **Google AI**: Requires `GOOGLE_AI_API_KEY`

### File Limits
- `MAX_FILE_SIZE`: Maximum file size (default: 50MB)
- `ALLOWED_FILE_TYPES`: Comma-separated file types

## Monitoring

### Health Check
The service provides a health check endpoint at `/file-extraction/health`

### Logs
All operations are logged with appropriate levels:
- INFO: Normal operations
- WARN: Non-critical issues
- ERROR: Critical failures

## Troubleshooting

### Common Issues

1. **File Processing Fails**
   - Check file format is supported
   - Verify file URL is accessible
   - Check API keys are configured

2. **Embedding Generation Fails**
   - Verify AI provider API keys
   - Check rate limits
   - Ensure text is not empty

3. **Database Connection Issues**
   - Verify Supabase credentials
   - Check database schema
   - Ensure RLS policies allow service role access

### Debug Mode

Run with debug logging:
```bash
npm run start:debug
```

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests
5. Submit a pull request

## License

MIT License