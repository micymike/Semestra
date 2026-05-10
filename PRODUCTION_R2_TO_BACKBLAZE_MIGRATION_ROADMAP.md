# Production R2 to Backblaze B2 Migration Roadmap

## 🎯 Objective
Replace Cloudflare R2 with Backblaze B2 in production without breaking any existing functionality, maintaining all endpoints, logic, and API contracts.

## 📋 Current State Analysis
- **Current Storage**: Cloudflare R2 (`r2.service.ts`)
- **Controller**: `storage.controller.ts` (fully functional)
- **Database**: File records with `public_id` storing R2 keys
- **Endpoints**: All working (upload, download, delete, etc.)
- **Frontend**: Integrated with existing API contracts

## 🚀 Migration Strategy: Single Provider Replacement

### Phase 1: Environment Setup (Day 1)
**Goal**: Add Backblaze B2 configuration without affecting R2

#### 1.1 Environment Variables
```env
# Add to .env.production
B2_KEY_ID=0056733bdc7e02a0000000003
B2_APPLICATION_KEY=K005IGtgmWoJN4D0pSBrAkkkFo7MkuE
B2_BUCKET_NAME=semestra
B2_REGION=us-east-005
B2_ENDPOINT=https://s3.us-east-005.backblazeb2.com
B2_PUBLIC_URL=https://f005.backblazeb2.com/file
```

#### 1.2 Backup Current Configuration
```bash
# Create backup of current R2 service
cp backend/src/storage/r2.service.ts backend/src/storage/r2.service.ts.backup
```

### Phase 2: Service Replacement (Day 2)
**Goal**: Replace R2Service with BackblazeB2Service in existing file

#### 2.1 Update r2.service.ts → BackblazeB2Service
**File**: `backend/src/storage/r2.service.ts`

**Key Changes**:
- Update constructor to use B2 credentials
- Change endpoint configuration
- Update public URL generation
- Maintain identical interface (no breaking changes)
- Keep all method signatures the same

#### 2.2 Critical Implementation Details
```typescript
// Constructor changes
constructor() {
  const keyId = process.env.B2_KEY_ID;
  const applicationKey = process.env.B2_APPLICATION_KEY;
  this.bucketName = process.env.B2_BUCKET_NAME || 'semestra';
  const region = process.env.B2_REGION || 'us-east-005';
  const endpoint = process.env.B2_ENDPOINT || `https://s3.${region}.backblazeb2.com`;
  const publicUrl = process.env.B2_PUBLIC_URL || `https://f005.backblazeb2.com/file`;

  if (!keyId || !applicationKey) {
    throw new Error('Backblaze B2 credentials not configured');
  }

  this.s3 = new S3Client({
    region,
    endpoint,
    credentials: {
      accessKeyId: keyId,
      secretAccessKey: applicationKey,
    },
    forcePathStyle: false, // B2 uses different path style
  });

  this.publicUrl = publicUrl;
}
```

#### 2.3 Metadata Handling Fix
```typescript
// Update upload methods to handle lowercase metadata keys
Metadata: {
  unitid: options.unitId,  // Convert to lowercase
  originalname: options.fileName,
  uploadedat: new Date().toISOString(),
  uploaderid: options.metadata?.uploaderId,
  description: options.metadata?.description,
  category: options.metadata?.category,
  tags: options.metadata?.tags,
  ...options.metadata,
}
```

#### 2.4 Public URL Generation
```typescript
// Update public URL generation
return {
  fileId: this.generateFileId(options.unitId, options.fileName),
  fileUrl: `${this.publicUrl}/${this.bucketName}/${key}`,
  publicUrl: `${this.publicUrl}/${this.bucketName}/${key}`,
  key: key,
  etag: result.ETag,
};
```

### Phase 3: Testing & Validation (Day 3)
**Goal**: Ensure all functionality works with B2

#### 3.1 Unit Tests
```bash
# Test individual service methods
cd backend
npm run test:storage
```

#### 3.2 Integration Tests
- Test all endpoints with B2
- Verify file upload/download
- Check metadata handling
- Validate public URLs

#### 3.3 Health Check Update
```typescript
// Update health check endpoint for B2
async checkBucketAccess(): Promise<boolean> {
  try {
    const command = new HeadBucketCommand({
      Bucket: this.bucketName,
    });
    await this.s3.send(command);
    return true;
  } catch (error) {
    this.logger.error('B2 bucket access check failed', error);
    return false;
  }
}
```

### Phase 4: Production Deployment (Day 4)
**Goal**: Deploy to production with zero downtime

#### 4.1 Deployment Steps
1. **Update environment variables** in production
2. **Deploy updated service** (no controller changes needed)
3. **Monitor health checks**
4. **Verify file operations**

#### 4.2 Rollback Plan
```bash
# If issues arise, rollback quickly
git checkout previous_commit
npm run build
npm run start:prod
```

### Phase 5: Post-Migration (Day 5)
**Goal**: Clean up and optimize

#### 5.1 Performance Monitoring
- Monitor upload speeds
- Check error rates
- Verify storage costs

#### 5.2 Documentation Updates
- Update README.md
- Update API documentation
- Update deployment guides

## 🔧 Implementation Checklist

### ✅ Pre-Migration
- [ ] Backup current R2 service
- [ ] Add B2 environment variables
- [ ] Test B2 credentials
- [ ] Verify bucket permissions

### ✅ Migration
- [ ] Update r2.service.ts with B2 configuration
- [ ] Fix metadata key handling (lowercase)
- [ ] Update public URL generation
- [ ] Test all service methods

### ✅ Post-Migration
- [ ] Deploy to production
- [ ] Monitor health checks
- [ ] Verify all endpoints work
- [ ] Clean up old R2 references

## 🚨 Critical Considerations

### 1. **Zero Breaking Changes**
- All API endpoints remain identical
- Frontend requires no changes
- Database schema unchanged
- Response formats preserved

### 2. **Data Compatibility**
- Existing file records in database remain valid
- `public_id` field continues to work
- No data migration required

### 3. **Error Handling**
- Update error codes for B2 (404, 403 vs AWS codes)
- Maintain same error response format
- Preserve logging structure

### 4. **Performance**
- Monitor B2 vs R2 performance
- Adjust timeouts if needed
- Optimize for B2 characteristics

## 📊 Success Metrics

### Technical Metrics
- [ ] All endpoints return 200 OK
- [ ] File upload/download success rate >99%
- [ ] Health checks pass
- [ ] Error rates <1%

### Business Metrics
- [ ] Zero user-reported issues
- [ ] No frontend changes required
- [ ] All file operations work
- [ ] Storage costs optimized

## 🎉 Expected Outcome

After migration:
- **Same API endpoints**: `/storage/upload`, `/storage/download-url/:fileId`, etc.
- **Same response format**: No frontend changes needed
- **Same functionality**: All features work identically
- **Better performance**: Optimized for your use case
- **Cost optimization**: Potentially lower storage costs

## 🔄 Timeline Summary

| Day | Task | Status |
|-----|------|--------|
| 1 | Environment setup | ⏳ Pending |
| 2 | Service replacement | ⏳ Pending |
| 3 | Testing & validation | ⏳ Pending |
| 4 | Production deployment | ⏳ Pending |
| 5 | Post-migration cleanup | ⏳ Pending |

**Total Migration Time**: 5 days
**Risk Level**: Low (single provider replacement)
**Downtime**: Zero (maintaining all endpoints)
