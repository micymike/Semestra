# R2 Storage Implementation Guide

## Overview

This guide covers the complete R2 storage implementation in the Semestra backend, including migration from Cloudinary and production deployment considerations.

## Architecture

```
Frontend → Backend API → R2 Storage → Database
    ↓           ↓           ↓           ↓
  Upload    Authentication  Files     File Records
  Files       +           Upload     + Metadata
            Authorization  URLs      + Migration
```

## Implementation Components

### 1. Backend Services

#### R2Service (`backend/src/storage/r2.service.ts`)
- **Purpose**: Direct R2 operations using AWS SDK
- **Features**:
  - File upload/download
  - Presigned URL generation
  - File metadata management
  - Bucket access verification

#### StorageController (`backend/src/storage/storage.controller.ts`)
- **Purpose**: HTTP API endpoints for file operations
- **Endpoints**:
  - `POST /storage/generate-upload-url` - Get presigned upload URL
  - `POST /storage/upload` - Direct file upload
  - `GET /storage/download-url/:fileId` - Get download URL
  - `GET /storage/file/:fileId` - Get file information
  - `POST /storage/file/:fileId/update` - Update file metadata
  - `DELETE /storage/file/:fileId` - Delete file
  - `GET /storage/unit/:unitId/files` - List unit files
  - `GET /storage/health` - Check storage health

#### SupabaseService (Enhanced)
- **Purpose**: Database operations for file records
- **Features**:
  - File CRUD operations
  - User permission checks
  - Unit enrollment verification
  - Migration support

### 2. Database Schema

#### New Columns
```sql
-- Storage provider tracking
storage_provider TEXT DEFAULT 'cloudinary' CHECK (storage_provider IN ('cloudinary', 'r2'))

-- R2-specific fields
r2_key TEXT                    -- R2 object key
r2_etag TEXT                   -- R2 object ETag
r2_last_modified TIMESTAMP     -- R2 last modified

-- Migration tracking
migration_status TEXT DEFAULT 'pending' CHECK (migration_status IN ('pending', 'migrating', 'completed', 'failed'))
migration_error TEXT           -- Migration error details
```

#### Migration Functions
- `migrate_file_to_r2(file_id)` - Migrate single file
- `migrate_all_files_to_r2(batch_size)` - Batch migration
- `get_migration_progress()` - Progress tracking
- `update_r2_file_url(file_id, new_url)` - Update file URL

### 3. Environment Configuration

#### Backend Environment Variables
```bash
# R2 Configuration
R2_ACCOUNT_ID=46e10faec67ce10a66ee4def08a0b646
R2_ACCESS_KEY_ID=a14ba3a1e30ad0725e63bee64e99611f
R2_SECRET_ACCESS_KEY=7c9c003ddf0b83416d4bedfaafe11ecf841c6793441c72389e95c4970d246261
R2_BUCKET_NAME=learninghub
R2_PUBLIC_ACCOUNT_ID=46e10faec67ce10a66ee4def08a0b646

# Supabase Configuration
SUPABASE_URL=https://xhwpzcqgjfhimxhozzxj.supabase.co
SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

## Migration Strategy

### Phase 1: Database Migration
1. Run migration script: `python run-r2-migration.py`
2. Verify new columns and functions
3. Check initial migration status

### Phase 2: Backend Deployment
1. Update backend code with new storage module
2. Install dependencies: `npm install`
3. Test R2 connectivity: `GET /storage/health`
4. Verify endpoints work correctly

### Phase 3: Gradual Migration
1. New uploads go to R2 automatically
2. Existing Cloudinary files marked for migration
3. Background process migrates files in batches
4. Monitor migration progress

### Phase 4: Frontend Updates
1. Update upload endpoints to use backend
2. Modify file URL generation for R2
3. Update download logic for presigned URLs
4. Test complete pipeline

## API Usage Examples

### Generate Upload URL
```typescript
POST /storage/generate-upload-url
{
  "unitId": "unit-123",
  "fileName": "lecture-notes.pdf",
  "contentType": "application/pdf",
  "description": "Week 5 lecture notes",
  "category": "NOTES",
  "tags": ["week-5", "algorithms"]
}

Response:
{
  "success": true,
  "uploadUrl": "https://...",
  "publicUrl": "https://pub-.../units/unit-123/...",
  "fileId": "r2_unit-123_...",
  "key": "units/unit-123/..."
}
```

### Direct Upload
```typescript
POST /storage/upload
Content-Type: multipart/form-data

Form Data:
- file: [binary file data]
- unitId: "unit-123"
- fileName: "assignment.pdf"
- contentType: "application/pdf"
- category: "ASSIGNMENTS"
```

### Get File Info
```typescript
GET /storage/file/:fileId

Response:
{
  "success": true,
  "file": {
    "id": "r2_unit-123_...",
    "title": "Lecture Notes",
    "fileUrl": "https://pub-.../units/unit-123/...",
    "fileType": "PDF",
    "category": "NOTES",
    "tags": ["week-5", "algorithms"],
    "uploader": {
      "id": "user-123",
      "fullName": "John Doe"
    },
    "unit": {
      "id": "unit-123",
      "name": "Data Structures"
    }
  }
}
```

## Production Deployment

### Pre-deployment Checklist
- [ ] R2 bucket configured and accessible
- [ ] Environment variables set correctly
- [ ] Database migration tested
- [ ] Backup of existing Cloudinary files
- [ ] Monitoring and logging configured

### Deployment Steps
1. **Database Migration**
   ```bash
   python run-r2-migration.py
   ```

2. **Backend Update**
   ```bash
   cd backend
   npm install
   npm run build
   npm run start:prod
   ```

3. **Health Check**
   ```bash
   curl https://your-backend.com/storage/health
   ```

4. **Migration Monitoring**
   ```sql
   SELECT * FROM get_migration_progress();
   ```

### Post-deployment Monitoring
- Monitor R2 storage usage
- Track migration progress
- Check error rates
- Verify file accessibility

## Testing

### Backend Tests
```bash
# Test R2 implementation
python test-backend-r2.py

# Test simple R2 upload
python test-r2-simple.py
```

### Integration Tests
- Test upload pipeline end-to-end
- Verify file accessibility
- Check permission enforcement
- Test migration functionality

## Troubleshooting

### Common Issues

#### R2 Connection Failed
- Check credentials in environment variables
- Verify bucket exists and is accessible
- Ensure AWS SDK version compatibility

#### Migration Stuck
- Check migration_status table
- Review migration_error column
- Run migration in smaller batches

#### File Not Accessible
- Verify public URL format
- Check R2 bucket permissions
- Ensure file migration completed

### Debug Commands
```sql
-- Check migration status
SELECT * FROM get_migration_progress();

-- Check failed migrations
SELECT * FROM files WHERE migration_status = 'failed';

-- Check R2 file records
SELECT * FROM files WHERE storage_provider = 'r2' LIMIT 10;
```

## Performance Considerations

### R2 Optimization
- Use appropriate file naming conventions
- Implement file size limits
- Cache presigned URLs when possible
- Monitor R2 API rate limits

### Database Optimization
- Indexes on migration columns
- Batch processing for migrations
- Regular cleanup of failed migrations

## Security

### Access Control
- Enforce unit enrollment verification
- Validate file permissions
- Use presigned URLs for access
- Audit file operations

### Data Protection
- Encrypt sensitive files
- Implement file retention policies
- Regular security audits
- Backup critical files

## Future Enhancements

### Planned Features
- Automatic file compression
- Smart file categorization
- Advanced search capabilities
- File versioning
- CDN integration

### Scalability
- Multi-bucket support
- Load balancing
- Distributed processing
- Performance monitoring

## Support

For issues and questions:
1. Check this guide
2. Review error logs
3. Test with provided scripts
4. Monitor migration progress
5. Contact development team

---

**Note**: This implementation maintains backward compatibility with Cloudinary while gradually migrating to R2 storage. The frontend can continue using existing URLs during the transition period.
