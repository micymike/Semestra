// Load environment variables
require('dotenv').config();

const { R2Service } = require('./dist/storage/r2.service');

async function testB2Health() {
  console.log('🚀 Testing Backblaze B2 Health Check\n');
  
  try {
    console.log('📋 Environment variables:');
    console.log(`   B2_KEY_ID: ${process.env.B2_KEY_ID ? '✅ Set' : '❌ Missing'}`);
    console.log(`   B2_APPLICATION_KEY: ${process.env.B2_APPLICATION_KEY ? '✅ Set' : '❌ Missing'}`);
    console.log(`   B2_BUCKET_NAME: ${process.env.B2_BUCKET_NAME || 'semestra'}`);
    console.log(`   B2_REGION: ${process.env.B2_REGION || 'us-east-005'}`);
    console.log(`   B2_ENDPOINT: ${process.env.B2_ENDPOINT || 'https://s3.us-east-005.backblazeb2.com'}`);
    
    // Initialize the service
    console.log('\n🔧 Initializing R2Service with B2 configuration...');
    const r2Service = new R2Service();
    
    // Test bucket access
    console.log('\n📊 Testing bucket access...');
    const isAccessible = await r2Service.checkBucketAccess();
    console.log(`${isAccessible ? '✅' : '❌'} Bucket accessible: ${isAccessible}`);
    
    if (isAccessible) {
      // Get bucket info
      console.log('\n📋 Getting bucket info...');
      const bucketInfo = r2Service.getBucketInfo();
      console.log(`✅ Bucket Name: ${bucketInfo.name}`);
      console.log(`✅ Endpoint: ${bucketInfo.endpoint}`);
      console.log(`✅ Public URL: ${bucketInfo.publicUrl}`);
      
      console.log('\n🎉 Backblaze B2 integration is ready!');
    } else {
      console.log('\n❌ Bucket access failed. Check credentials and permissions.');
    }
    
  } catch (error) {
    console.error('❌ Test failed:', error.message);
    if (error.stack) {
      console.error('Stack:', error.stack);
    }
  }
}

testB2Health();
