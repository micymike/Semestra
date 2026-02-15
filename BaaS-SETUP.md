# Complete BaaS Setup Guide - Supabase + Cloudinary

## 🎯 Overview

This setup provides a complete Backend-as-a-Service solution using Supabase and Cloudinary, eliminating the need for a separate backend server. Everything works directly from your React Native app.

## 📋 Architecture

```
React Native App
       ↓
Supabase (Database + Auth + Edge Functions)
       ↓
Cloudinary (File Storage + AI Processing)
```

## 🚀 Features

- ✅ **Direct file uploads** from React Native to Cloudinary
- ✅ **Automatic AI processing** (OCR, categorization, embeddings)
- ✅ **Real-time updates** via Supabase subscriptions
- ✅ **Secure authentication** and permissions
- ✅ **No backend server required**
- ✅ **Semantic search** with embeddings
- ✅ **Automatic webhook processing**

## 📦 Required Environment Variables

### Supabase
```bash
# Supabase Configuration
EXPO_PUBLIC_SUPABASE_URL=your-project.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your-anon-key

# For Edge Functions
SUPABASE_URL=your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
```

### Cloudinary
```bash
# Cloudinary Configuration (set in Supabase secrets)
CLOUDINARY_CLOUD_NAME=your-cloud-name
CLOUDINARY_API_KEY=your-api-key
CLOUDINARY_API_SECRET=your-api-secret
```

### Azure OpenAI (for embeddings and AI processing)
```bash
# Azure OpenAI Configuration (set in Supabase secrets)
AZURE_OPENAI_ENDPOINT=your-azure-openai-endpoint
AZURE_OPENAI_API_KEY=your-azure-openai-key
AZURE_OPENAI_DEPLOYMENT_NAME=gpt-4o-mini
AZURE_OPENAI_EMBEDDING_DEPLOYMENT=text-embedding-3-small
```

## 🔧 Setup Instructions

### 1. Deploy Supabase Edge Functions

```bash
# Deploy edge functions
supabase functions deploy cloudinary-webhook --no-verify-jwt
supabase functions deploy process-embeddings
supabase functions deploy generate-upload-params
supabase functions deploy delete-cloudinary-file
supabase functions deploy global-search
supabase functions deploy archival
```

### 2. Set Environment Secrets

```bash
# Set Cloudinary secrets
supabase secrets set CLOUDINARY_CLOUD_NAME=your-cloud-name
supabase secrets set CLOUDINARY_API_KEY=your-api-key
supabase secrets set CLOUDINARY_API_SECRET=your-api-secret

# Set Azure OpenAI secrets
supabase secrets set AZURE_OPENAI_ENDPOINT=your-azure-openai-endpoint
supabase secrets set AZURE_OPENAI_API_KEY=your-azure-openai-key
supabase secrets set AZURE_OPENAI_DEPLOYMENT_NAME=gpt-4o-mini
supabase secrets set AZURE_OPENAI_EMBEDDING_DEPLOYMENT=text-embedding-3-small


### 3. Configure Cloudinary Webhook

1. Go to your Cloudinary dashboard
2. Navigate to Settings → Webhooks
3. Add new webhook with URL:
   ```
   https://your-project.supabase.co/functions/v1/cloudinary-webhook
   ```
4. Set events to: Upload, Delete
5. Set secret to match your `CLOUDINARY_API_SECRET`

### 4. Update Database Schema

Make sure your database has these tables (see `database/archival-schema.sql`):

```sql
-- Files table
CREATE TABLE files (
  id TEXT PRIMARY KEY,
  unit_id TEXT REFERENCES units(id),
  uploader_id TEXT REFERENCES auth.users(id),
  title TEXT NOT NULL,
  description TEXT,
  file_url TEXT NOT NULL,
  file_type TEXT NOT NULL,
  file_size BIGINT,
  category TEXT,
  tags TEXT[],
  public_id TEXT,
  processing_status TEXT DEFAULT 'pending',
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Document embeddings for search
CREATE TABLE document_embeddings (
  id TEXT PRIMARY KEY,
  file_id TEXT REFERENCES files(id) ON DELETE CASCADE,
  unit_id TEXT REFERENCES units(id),
  chunk_text TEXT NOT NULL,
  chunk_index INTEGER NOT NULL,
  embedding vector(1536),
  created_at TIMESTAMP DEFAULT NOW()
);

-- Embedding jobs for tracking processing
CREATE TABLE embedding_jobs (
  id TEXT PRIMARY KEY,
  file_id TEXT REFERENCES files(id),
  unit_id TEXT REFERENCES units(id),
  status TEXT DEFAULT 'pending',
  total_chunks INTEGER DEFAULT 0,
  processed_chunks INTEGER DEFAULT 0,
  error TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);
```

### 5. Enable pgvector Extension

```sql
-- Enable vector extension for embeddings
CREATE EXTENSION IF NOT EXISTS vector;
```

## 📱 React Native Usage

### File Upload

```typescript
import BaasService from '../lib/baas-service'

// Upload file
const uploadFile = async (file: File, unitId: string) => {
  try {
    const result = await BaasService.uploadFile(file, {
      unitId,
      fileName: file.name,
      fileType: file.type,
      metadata: { description: 'Study material' }
    })
    
    console.log('File uploaded:', result.fileId)
    return result
  } catch (error) {
    console.error('Upload failed:', error)
  }
}
```

### Get Files with Real-time Updates

```typescript
// Get files for a unit
const files = await BaasService.getUnitFiles(unitId, {
  page: 1,
  pageSize: 20,
  category: 'NOTES'
})

// Subscribe to real-time updates
const subscription = BaasService.subscribeToFiles(unitId, (payload) => {
  console.log('File update:', payload)
  // Refresh your file list
})

// Cleanup subscription
subscription.unsubscribe()
```

### Search Files

```typescript
// Semantic search
const searchResults = await BaasService.searchFiles('machine learning algorithms', {
  unitId: 'unit-123',
  limit: 10
})
```

### Delete File

```typescript
// Delete file (with permission checks)
await BaasService.deleteFile(fileId)
```

## 🔍 Search Functionality

The system provides two types of search:

### 1. Full-text Search
```typescript
// Basic text search
const results = await BaasService.searchFiles('exam questions')
```

### 2. Semantic Search (via Edge Function)
```typescript
// Semantic search using embeddings
const { data } = await supabase.functions.invoke('global-search', {
  body: {
    query: 'machine learning algorithms',
    filters: {
      itemTypes: ['file'],
      unitIds: ['unit-123']
    },
    limit: 20
  }
})
```

## 🔄 Processing Workflow

1. **Upload**: React Native → Cloudinary (direct)
2. **Webhook**: Cloudinary → Supabase Edge Function
3. **Processing**: Edge Function → OpenAI → Database
4. **Real-time**: Database → React Native (subscriptions)

## 🛡️ Security Features

- **JWT Authentication**: Supabase auth with row-level security
- **Signed Uploads**: Cloudinary signed parameters prevent unauthorized uploads
- **Permission Checks**: Users can only access files from enrolled units
- **Webhook Validation**: Cloudinary webhook signatures verified
- **Input Sanitization**: All inputs validated and sanitized

## 📊 Monitoring

### Check Processing Status
```typescript
// Get file processing status
const status = await BaasService.getFileProcessingStatus(fileId)
console.log('Status:', status?.status) // pending | processing | completed | failed
```

### Get Unit Statistics
```typescript
// Get file statistics for a unit
const stats = await BaasService.getUnitFileStats(unitId)
console.log('Total files:', stats.totalFiles)
console.log('By category:', stats.byCategory)
```

## 🚨 Error Handling

All functions include comprehensive error handling:

```typescript
try {
  const result = await BaasService.uploadFile(file, options)
} catch (error) {
  if (error.message.includes('Unauthorized')) {
    // Handle auth error
  } else if (error.message.includes('Not enrolled')) {
    // Handle permission error
  } else {
    // Handle other errors
  }
}
```

## 🔄 Real-time Subscriptions

The system automatically updates your React Native app when:

- New files are uploaded
- Files are processed
- Files are deleted
- Embeddings are generated

Example subscription:
```typescript
const subscription = supabase
  .channel(`unit-${unitId}`)
  .on('postgres_changes', {
    event: '*',
    schema: 'public',
    table: 'files',
    filter: `unit_id=eq.${unitId}`
  }, (payload) => {
    // Handle file updates
    if (payload.eventType === 'INSERT') {
      // New file uploaded
    } else if (payload.eventType === 'UPDATE') {
      // File processing completed
    } else if (payload.eventType === 'DELETE') {
      // File deleted
    }
  })
  .subscribe()
```

## 🎉 Benefits

1. **No Backend Server**: Everything runs on Supabase Edge Functions
2. **Scalable**: Auto-scales with your user base
3. **Cost Effective**: Pay only for what you use
4. **Real-time**: Instant updates across all devices
5. **Secure**: Enterprise-grade security
6. **AI-Powered**: Automatic text extraction and categorization
7. **Search**: Full-text and semantic search capabilities

## 📝 Next Steps

1. Deploy the Edge Functions
2. Set up environment variables
3. Configure Cloudinary webhook
4. Test file uploads from your React Native app
5. Monitor processing via the dashboard

You now have a complete BaaS solution that works entirely from your React Native app! 🚀
