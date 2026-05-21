# R2 Frontend Migration Guide

## Overview

This guide covers how to migrate your frontend from the current file upload system to R2 storage without breaking existing functionality for live users.

## Architecture

```
Frontend App
    ↓
Unified File Upload Service
    ↓
┌─────────────────┬─────────────────┐
│   Current       │     R2          │
│   Storage       │   Storage       │
│   (Supabase)    │   (Backend)     │
└─────────────────┴─────────────────┘
```

## Migration Strategy

### Phase 1: Preparation (Safe - No Impact)

1. **Add R2 Service Files**
   - `lib/r2-file-upload.ts` - R2-specific service
   - `lib/unified-file-upload.ts` - Unified service with switch
   - `components/file-upload-example.tsx` - Test component

2. **Update Environment Variables**
   ```bash
   # Add to your .env file
   EXPO_PUBLIC_USE_R2_STORAGE=false  # Start with current storage
   EXPO_PUBLIC_BACKEND_URL=http://localhost:3001  # Backend URL
   ```

3. **Install Dependencies**
   ```bash
   npm install  # Already installed if you have the latest
   ```

### Phase 2: Testing (Safe - No Impact)

1. **Test R2 Integration**
   ```bash
   # Run the test script
   npx ts-node test-frontend-r2.ts
   ```

2. **Test with Example Component**
   - Add `FileUploadExample` component to a test screen
   - Switch between storage modes
   - Test upload functionality

3. **Verify Backend Endpoints**
   - Ensure backend is running on port 3001
   - Test health endpoint: `GET /storage/health`

### Phase 3: Gradual Rollout (Controlled Impact)

1. **Enable R2 for Testing**
   ```bash
   # Set environment variable
   EXPO_PUBLIC_USE_R2_STORAGE=true
   ```

2. **Update One Component at a Time**

   **Before (Current):**
   ```typescript
   import { fileUploadService } from '../lib/file-upload';
   
   const result = await fileUploadService.uploadFile(file, options);
   ```

   **After (Unified):**
   ```typescript
   import { unifiedFileUploadService } from '../lib/unified-file-upload';
   
   const result = await unifiedFileUploadService.uploadFile(file, options);
   ```

3. **Test Each Component**
   - File upload screens
   - Document viewers
   - File management interfaces

### Phase 4: Full Migration (Complete Switch)

1. **Enable R2 by Default**
   ```bash
   # Set in production environment
   EXPO_PUBLIC_USE_R2_STORAGE=true
   ```

2. **Remove Old Service References**
   - Replace all `fileUploadService` imports
   - Update component implementations
   - Remove unused imports

3. **Clean Up Code**
   - Remove `lib/file-upload.ts` (if no longer needed)
   - Remove unified service if you want direct R2 integration

## Implementation Examples

### 1. File Upload Component

```typescript
import React, { useState } from 'react';
import { unifiedFileUploadService } from '../lib/unified-file-upload';

export const FileUploadComponent = () => {
  const [uploading, setUploading] = useState(false);

  const handleUpload = async (file: File) => {
    setUploading(true);
    try {
      const result = await unifiedFileUploadService.uploadFile(file, {
        unitId: 'unit-123',
        uploaderId: 'user-123',
        fileName: file.name,
        category: 'NOTES',
      });
      
      console.log('Upload successful:', result.fileId);
    } catch (error) {
      console.error('Upload failed:', error);
    } finally {
      setUploading(false);
    }
  };

  return (
    // Your upload UI
    <button onClick={() => handleUpload(selectedFile)}>
      Upload File
    </button>
  );
};
```

### 2. File Listing Component

```typescript
import React, { useEffect, useState } from 'react';
import { unifiedFileUploadService } from '../lib/unified-file-upload';

export const FileListComponent = ({ unitId, userId }) => {
  const [files, setFiles] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const loadFiles = async () => {
      try {
        const result = await unifiedFileUploadService.getUnitFiles(unitId, userId, {
          page: 1,
          limit: 20,
          sortBy: 'createdAt',
          sortOrder: 'desc',
        });
        setFiles(result.files);
      } catch (error) {
        console.error('Failed to load files:', error);
      } finally {
        setLoading(false);
      }
    };

    loadFiles();
  }, [unitId, userId]);

  return (
    // Your file listing UI
    <div>
      {files.map(file => (
        <div key={file.id}>
          {file.title} ({file.file_type})
        </div>
      ))}
    </div>
  );
};
```

### 3. File Download Component

```typescript
import { unifiedFileUploadService } from '../lib/unified-file-upload';

export const FileDownloadComponent = ({ fileId }) => {
  const handleDownload = async () => {
    try {
      const downloadUrl = await unifiedFileUploadService.getDownloadUrl(fileId);
      window.open(downloadUrl.downloadUrl, '_blank');
    } catch (error) {
      console.error('Download failed:', error);
    }
  };

  return (
    <button onClick={handleDownload}>
      Download File
    </button>
  );
};
```

## Error Handling

### Common Issues and Solutions

1. **Backend Not Running**
   ```typescript
   // Check if backend is accessible
   try {
     await unifiedFileUploadService.checkStorageHealth();
   } catch (error) {
     console.error('Backend not accessible:', error);
     // Fall back to current storage or show error
   }
   ```

2. **Authentication Issues**
   ```typescript
   // Ensure user is authenticated
   const { data: { session } } = await supabase.auth.getSession();
   if (!session) {
     // Redirect to login or show auth error
     return;
   }
   ```

3. **File Size Limits**
   ```typescript
   // Check file size before upload
   const MAX_FILE_SIZE = 50 * 1024 * 1024; // 50MB
   if (file.size > MAX_FILE_SIZE) {
     Alert.alert('Error', 'File too large (max 50MB)');
     return;
   }
   ```

## Testing Checklist

### Before Production Release

- [ ] Backend R2 endpoints are working
- [ ] Environment variables are set correctly
- [ ] Test files upload successfully
- [ ] Test file downloads work
- [ ] Test file listing works
- [ ] Test file metadata updates work
- [ ] Test file deletion works
- [ ] Error handling works properly
- [ ] Authentication is enforced
- [ ] File size limits are enforced

### Production Monitoring

- [ ] Monitor upload success rates
- [ ] Monitor error rates
- [ ] Check R2 storage usage
- [ ] Monitor backend performance
- [ ] Check authentication failures

## Rollback Plan

### If Issues Occur

1. **Immediate Rollback**
   ```bash
   # Set environment variable
   EXPO_PUBLIC_USE_R2_STORAGE=false
   ```

2. **Restart App**
   - Clear app cache if needed
   - Restart the application

3. **Verify Functionality**
   - Test uploads work with current storage
   - Check all file operations work

### Investigation Steps

1. Check backend logs for errors
2. Verify R2 configuration
3. Test network connectivity
4. Check authentication flow
5. Review recent code changes

## Performance Considerations

### R2 Advantages

- **Faster Uploads**: Direct uploads to R2
- **Better Scaling**: No processing bottlenecks
- **Cost Effective**: Cheaper than Cloudinary
- **More Control**: Full control over storage

### Optimization Tips

1. **Use Presigned URLs**: For large files
2. **Implement Caching**: For file metadata
3. **Batch Operations**: For multiple files
4. **Progress Indicators**: For better UX
5. **Error Recovery**: For failed uploads

## Security Considerations

### R2 Security

1. **Authentication**: Enforced at backend level
2. **Authorization**: Unit enrollment checks
3. **File Access**: Presigned URLs for private files
4. **Data Validation**: File type and size checks

### Best Practices

1. Always validate file types
2. Implement file size limits
3. Use HTTPS for all uploads
4. Log all file operations
5. Regular security audits

## Support

### Getting Help

1. **Check Logs**: Backend and frontend logs
2. **Test Components**: Use provided examples
3. **Review Documentation**: Backend and R2 guides
4. **Contact Team**: For critical issues

### Common Questions

**Q: Will existing files still work?**
A: Yes, existing files continue to work. New files use R2 when enabled.

**Q: Can I switch back to current storage?**
A: Yes, just set `EXPO_PUBLIC_USE_R2_STORAGE=false`.

**Q: What happens to files uploaded with R2 if I switch back?**
A: Files remain in R2 but new uploads use current storage.

**Q: How do I migrate existing files to R2?**
A: Use the backend migration scripts provided.

---

## Next Steps

1. **Test Integration**: Use the provided test scripts
2. **Update Components**: One component at a time
3. **Monitor Performance**: Watch for issues
4. **Full Migration**: When confident in R2 performance
5. **Clean Up**: Remove unused code when complete

Remember: The unified service allows you to switch between storage modes instantly, making migration safe and reversible!
