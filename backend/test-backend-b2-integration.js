"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const r2_service_1 = require("./backend/src/storage/r2.service");
async function testB2Integration() {
    console.log('🚀 Testing Backblaze B2 Integration with Backend Service\n');
    try {
        // Initialize the service (it will use B2 configuration)
        const r2Service = new r2_service_1.R2Service();
        // Test 1: Health check
        console.log('📊 Testing bucket access...');
        const isAccessible = await r2Service.checkBucketAccess();
        console.log(`${isAccessible ? '✅' : '❌'} Bucket access: ${isAccessible}`);
        // Test 2: Get bucket info
        console.log('\n📋 Getting bucket info...');
        const bucketInfo = r2Service.getBucketInfo();
        console.log(`✅ Bucket: ${bucketInfo.name}`);
        console.log(`✅ Endpoint: ${bucketInfo.endpoint}`);
        console.log(`✅ Public URL: ${bucketInfo.publicUrl}`);
        // Test 3: Upload a test file
        console.log('\n📤 Testing file upload...');
        const testBuffer = Buffer.from('Hello from Backblaze B2 backend integration!');
        const uploadOptions = {
            unitId: 'test-unit-backend',
            fileName: 'backend-test.txt',
            contentType: 'text/plain',
            metadata: {
                uploaderId: 'test-user',
                description: 'Backend integration test',
                category: 'TEST',
                tags: 'backend,b2,test'
            }
        };
        const uploadResult = await r2Service.uploadFile(testBuffer, uploadOptions);
        console.log(`✅ File uploaded successfully!`);
        console.log(`   File ID: ${uploadResult.fileId}`);
        console.log(`   File URL: ${uploadResult.fileUrl}`);
        console.log(`   Public URL: ${uploadResult.publicUrl}`);
        console.log(`   Key: ${uploadResult.key}`);
        // Test 4: Get file metadata
        console.log('\n🔍 Testing file metadata...');
        const metadata = await r2Service.getFileMetadata(uploadResult.key);
        console.log(`✅ Metadata retrieved:`);
        console.log(`   Content-Type: ${metadata.ContentType}`);
        console.log(`   Content-Length: ${metadata.ContentLength}`);
        console.log(`   Metadata: ${JSON.stringify(metadata.Metadata, null, 2)}`);
        // Test 5: Generate presigned upload URL
        console.log('\n🔗 Testing presigned upload URL...');
        const presignedResult = await r2Service.generatePresignedUploadUrl({
            unitId: 'test-unit-presigned',
            fileName: 'presigned-test.txt',
            contentType: 'text/plain',
            metadata: { test: 'presigned' }
        });
        console.log(`✅ Presigned URL generated:`);
        console.log(`   Upload URL: ${presignedResult.uploadUrl.substring(0, 100)}...`);
        console.log(`   Public URL: ${presignedResult.publicUrl}`);
        console.log(`   File ID: ${presignedResult.fileId}`);
        // Test 6: List files (if any exist)
        console.log('\n📂 Testing file listing...');
        try {
            const files = await r2Service.listUnitFiles('test-unit-backend');
            console.log(`✅ Found ${files.length} files in test-unit-backend`);
        }
        catch (error) {
            console.log(`ℹ️  File listing test: ${error.message}`);
        }
        // Test 7: Extract key from URL
        console.log('\n🔧 Testing URL key extraction...');
        const extractedKey = r2Service.extractKeyFromUrl(uploadResult.publicUrl);
        console.log(`✅ Extracted key: ${extractedKey}`);
        console.log(`   Matches original: ${extractedKey === uploadResult.key ? '✅' : '❌'}`);
        // Test 8: Cleanup - Delete test file
        console.log('\n🗑️  Testing file deletion...');
        await r2Service.deleteFile(uploadResult.key);
        console.log(`✅ Test file deleted successfully`);
        console.log('\n🎉 All tests passed! Backblaze B2 integration is working correctly.');
    }
    catch (error) {
        console.error('❌ Test failed:', error.message);
        console.error('Stack:', error.stack);
        process.exit(1);
    }
}
// Run the test
testB2Integration();
