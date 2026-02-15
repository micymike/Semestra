# Cloudinary Integration Guide

This guide covers the complete Cloudinary pipeline implementation for Semestra, including secure uploads, OCR processing, and AI-powered text extraction.

## Overview

The Cloudinary integration provides:
- **Secure file uploads** with unit-specific presets
- **Automatic OCR text extraction** from PDFs and images
- **AI-powered categorization** and tagging
- **Optimized file delivery** with previews and thumbnails
- **Webhook-driven processing** for real-time updates

## Architecture

```
Mobile App → Upload Service → Cloudinary → Webhook → AI Processing → Database
```

### Components

1. **Cloudinary Client** (`lib/cloudinary.ts`)
   - Configuration and authentication
   - Signed upload URL generation
   - File management operations
   - OCR text extraction

2. **File Upload Service** (`lib/file-upload.ts`)
   - Upload permission verification
   - File metadata management
   - Preview generation
   - Search and filtering

3. **Webhook Handler** (`api/webhooks/cloudinary.ts`)
   - Processes upload notifications
   - Triggers AI text extraction
   - Updates database records
   - Handles deletions

## Setup Instructions

### 1. Environment Configuration

```bash
# Add to .env file
CLOUDINARY_CLOUD_NAME="your-cloud-name"
CLOUDINARY_API_KEY="your-api-key"
CLOUDINARY_API_SECRET="your-api-secret"
API_BASE_URL="https://your-domain.com"
```

### 2. Database Setup

```bash
# Apply Cloudinary schema updates
psql $DATABASE_URL -f database/cloudinary-setup.sql
```

### 3. Install Dependencies

```bash
npm install cloudinary @cloudinary/util
```

## Upload Workflow

### Client-Side Upload

1. **Request Upload URL**
   ```typescript
   const uploadUrl = await fileUploadService.generateUploadUrl({
     unitId: 'unit-123',
     uploaderId: 'user-456',
     fileName: 'lecture-notes.pdf',
     category: 'NOTES',
     tags: ['week-3', 'algorithms']
   });
   ```

2. **Upload File**
   ```typescript
   const formData = new FormData();
   formData.append('file', file);
   formData.append('api_key', uploadUrl.apiKey);
   formData.append('timestamp', uploadUrl.timestamp.toString());
   formData.append('signature', uploadUrl.signature);
   formData.append('upload_preset', uploadUrl.params.upload_preset);

   const response = await fetch(uploadUrl.uploadUrl, {
     method: 'POST',
     body: formData
   });
   ```

### Server-Side Upload (Mobile App)

```typescript
const result = await fileUploadService.uploadFile(fileBuffer, {
  unitId: 'unit-123',
  uploaderId: 'user-456',
  fileName: 'assignment.pdf',
  description: 'Week 4 programming assignment',
  category: 'ASSIGNMENT',
  tags: ['programming', 'week-4']
});
```

## Webhook Processing

### Upload Events

When a file is uploaded to Cloudinary:

1. **Webhook Triggered** - Cloudinary sends POST to `/api/webhooks/cloudinary`
2. **Signature Verified** - Ensures request authenticity
3. **OCR Extraction** - Text extracted from PDFs/images
4. **AI Processing** - Categories and tags determined
5. **Database Update** - File record created with metadata
6. **Embedding Generation** - Text chunked and embedded for search

### Event Types

- `upload` - New file uploaded
- `delete` - File removed from Cloudinary

## OCR and AI Features

### Automatic Text Extraction

- **PDFs**: Full text extraction using advanced OCR
- **Images**: Text recognition from scanned documents
- **Chunking**: Text split into 1000-character chunks
- **Embeddings**: Azure OpenAI creates vector embeddings

### Smart Categorization

Files are automatically categorized based on:
- **Filename patterns** (exam, assignment, notes, slides)
- **Extracted text content**
- **AI-powered topic analysis**
- **User-provided tags**

### Preview Generation

- **PDFs**: First page converted to image preview
- **Images**: Optimized thumbnails
- **Documents**: Format-specific previews

## Security Features

### Signed Uploads

- **Time-based signatures** prevent unauthorized uploads
- **Unit-specific folders** ensure data isolation
- **Context metadata** tracks upload source

### Access Control

- **Enrollment verification** before upload
- **Role-based permissions** for editing/deleting
- **Unit-scoped access** to all file operations

### Webhook Security

- **Signature validation** using Cloudinary secret
- **Timestamp verification** prevents replay attacks
- **Request sanitization** for security

## API Endpoints

### Upload Operations

```typescript
// Generate signed upload URL
POST /api/upload/generate-url
{
  unitId: string;
  uploaderId: string;
  fileName: string;
  category?: string;
  tags?: string[];
}

// Direct file upload (mobile)
POST /api/upload/direct
Content-Type: multipart/form-data

// Get file information
GET /api/files/:fileId

// Update file metadata
PUT /api/files/:fileId
{
  title?: string;
  description?: string;
  category?: string;
  tags?: string[];
}

// Delete file
DELETE /api/files/:fileId

// List unit files
GET /api/units/:unitId/files?page=1&limit=20&category=NOTES&search=algorithms
```

### Webhook Endpoint

```typescript
POST /api/webhooks/cloudinary
Headers: {
  x-cld-signature: string;
  x-cld-timestamp: string;
}
```

## Performance Optimizations

### File Delivery

- **CDN caching** through Cloudinary
- **Format optimization** (WebP, AVIF)
- **Responsive images** with automatic sizing
- **Lazy loading** for previews

### Database Indexes

- **Unit-specific queries** optimized
- **Full-text search** with GIN indexes
- **Category filtering** indexes
- **Download tracking** indexes

### Caching Strategy

- **Preview URLs** cached for 24 hours
- **File metadata** cached per unit
- **Search results** cached temporarily
- **OCR results** stored permanently

## Monitoring and Troubleshooting

### Common Issues

1. **Upload Failures**
   - Check API credentials
   - Verify upload preset exists
   - Validate file size limits

2. **OCR Not Working**
   - Ensure OCR is enabled in preset
   - Check file format compatibility
   - Verify text extraction permissions

3. **Webhook Not Triggering**
   - Check webhook URL configuration
   - Verify signature validation
   - Review Cloudinary logs

### Debug Commands

```bash
# Test webhook endpoint
curl -X GET https://your-domain.com/api/webhooks/cloudinary

# Check upload presets
cloudinary api.resources upload_presets

# Verify file processing
cloudinary api.resource "public_id" { ocr: "adv_ocr" }
```

### Monitoring Metrics

- **Upload success rate**
- **OCR processing time**
- **File storage usage**
- **Webhook response times**
- **AI processing queue length`

## Best Practices

### File Organization

- **Unit-specific folders** for isolation
- **Descriptive filenames** for searchability
- **Consistent tagging** for categorization
- **Regular cleanup** of unused files

### Performance

- **Lazy loading** for file lists
- **Progressive loading** for large documents
- **Background processing** for OCR
- **Caching** for frequently accessed files

### Security

- **Regular credential rotation**
- **Monitor webhook access**
- **Validate all inputs**
- **Audit file operations**

## Future Enhancements

- **Video processing** for lecture recordings
- **Advanced OCR** for handwritten notes
- **AI-powered summarization**
- **Collaborative annotation**
- **Version control** for documents
