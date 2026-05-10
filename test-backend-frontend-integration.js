// Test backend API integration with Backblaze B2
require('dotenv').config();

const { r2FileUploadService } = require('./lib/r2-file-upload');

async function testBackendIntegration() {
  console.log('🧪 Testing Backend API Integration with Backblaze B2\n');
  
  try {
    // Test 1: Generate upload URL
    console.log('📋 Test 1: Generate upload URL');
    const uploadUrlResult = await r2FileUploadService.generateUploadUrl({
      unitId: 'test-unit-backend',
      fileName: 'backend-test.txt',
      contentType: 'text/plain',
      description: 'Backend integration test',
      category: 'OTHER',
      tags: ['test', 'backend']
    });
    
    console.log(`✅ Upload URL generated: ${uploadUrlResult.uploadUrl.substring(0, 100)}...`);
    console.log(`✅ Public URL: ${uploadUrlResult.publicUrl}`);
    console.log(`✅ File ID: ${uploadUrlResult.fileId}`);
    
    // Test 2: Check storage health
    console.log('\n📋 Test 2: Check storage health');
    const healthResult = await r2FileUploadService.checkStorageHealth();
    console.log(`✅ Storage accessible: ${healthResult.accessible}`);
    console.log(`✅ Bucket: ${healthResult.bucket.name}`);
    console.log(`✅ Endpoint: ${healthResult.bucket.endpoint}`);
    
    console.log('\n🎉 Backend API is working correctly with Backblaze B2!');
    
  } catch (error) {
    console.error('❌ Backend integration test failed:', error.message);
    console.error('Stack:', error.stack);
  }
}

testBackendIntegration();
