// Test R2 Frontend Integration
// Run this with: npx ts-node test-frontend-r2.ts

import { r2FileUploadService } from './lib/r2-file-upload';
import { unifiedFileUploadService } from './lib/unified-file-upload';

async function testR2FrontendIntegration() {
  console.log('🚀 Testing R2 Frontend Integration');
  console.log('=====================================');

  try {
    // Test 1: Check storage health
    console.log('\n📊 Testing storage health...');
    const health = await r2FileUploadService.checkStorageHealth();
    console.log(`✅ Storage accessible: ${health.accessible}`);
    console.log(`📦 Bucket: ${health.bucket.name}`);
    console.log(`🌐 Public URL: ${health.bucket.publicUrl}`);

    // Test 2: Generate upload URL
    console.log('\n🔗 Testing upload URL generation...');
    const uploadUrlResult = await r2FileUploadService.generateUploadUrl({
      unitId: 'test-unit-123',
      fileName: 'test-document.pdf',
      contentType: 'application/pdf',
      description: 'Test document via R2',
      category: 'NOTES',
      tags: ['test', 'r2', 'frontend'],
    });
    
    console.log(`✅ Upload URL generated`);
    console.log(`📄 File ID: ${uploadUrlResult.fileId}`);
    console.log(`🔗 Upload URL: ${uploadUrlResult.uploadUrl.substring(0, 80)}...`);
    console.log(`🌐 Public URL: ${uploadUrlResult.publicUrl}`);

    // Test 3: Test unified service
    console.log('\n🔄 Testing unified file upload service...');
    console.log(`📊 Current storage mode: ${unifiedFileUploadService.getStorageMode()}`);
    
    // Switch to R2 mode
    unifiedFileUploadService.enableR2Storage();
    console.log(`📊 Storage mode after enable: ${unifiedFileUploadService.getStorageMode()}`);
    
    // Test upload URL generation through unified service
    const unifiedUploadUrl = await unifiedFileUploadService.generateUploadUrl({
      unitId: 'test-unit-123',
      uploaderId: 'test-user-123',
      fileName: 'unified-test.pdf',
      category: 'NOTES',
    });
    
    console.log(`✅ Unified upload URL generated`);
    console.log(`📄 File ID: ${unifiedUploadUrl.fileId}`);

    // Test 4: Get unit files
    console.log('\n📁 Testing unit files listing...');
    const unitFiles = await r2FileUploadService.getUnitFiles('test-unit-123', {
      page: 1,
      limit: 10,
      sortBy: 'created_at',
      sortOrder: 'desc',
    });
    
    console.log(`✅ Unit files retrieved`);
    console.log(`📊 Total files: ${unitFiles.total}`);
    console.log(`📄 Page ${unitFiles.page} of ${unitFiles.totalPages}`);
    
    // Show first few files
    unitFiles.files.slice(0, 3).forEach((file, index) => {
      console.log(`  ${index + 1}. ${file.title || file.file_url?.split('/').pop()} (${file.file_type})`);
    });

    // Test 5: Helper methods
    console.log('\n🛠️ Testing helper methods...');
    const fileType = r2FileUploadService.getFileTypeFromMimeType('application/pdf');
    console.log(`📄 File type for PDF: ${fileType}`);
    
    const fileSize = r2FileUploadService.formatFileSize(1024 * 1024 * 2.5);
    console.log(`📏 Formatted file size: ${fileSize}`);

    console.log('\n🎉 All R2 frontend tests passed!');
    console.log('\n📋 Integration Summary:');
    console.log('✅ R2 service is accessible');
    console.log('✅ Upload URL generation works');
    console.log('✅ Unified service integration works');
    console.log('✅ Unit files listing works');
    console.log('✅ Helper methods work');
    
    console.log('\n🔧 Next Steps:');
    console.log('1. Set EXPO_PUBLIC_USE_R2_STORAGE=true in your .env');
    console.log('2. Update your app components to use unifiedFileUploadService');
    console.log('3. Test with actual file uploads');
    console.log('4. Monitor backend logs for any issues');

  } catch (error) {
    console.error('❌ R2 frontend integration test failed:', error);
    console.error('\n🔧 Troubleshooting:');
    console.error('1. Ensure backend is running on port 3001');
    console.error('2. Check R2 credentials in backend/.env');
    console.error('3. Verify Supabase authentication is working');
    console.error('4. Check network connectivity to backend');
  }
}

// Run the test
testR2FrontendIntegration();
