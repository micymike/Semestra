import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://xhwpzcqgjfhimxhozzxj.supabase.co';
// This should be the exact same key from your .env file or app config
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhod3B6Y3FnamZoaW14aG96enhqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMxOTYwMTIsImV4cCI6MjA4ODc3MjAxMn0.2s6aR0VYQh5qL5qR5qR5qR5qR5qR5qR5qR5qR5qR5qR5qR5qR5qR5qR5qR5qR5';

console.log('🔑 Testing with API key:', supabaseAnonKey.substring(0, 30) + '...');
console.log('🔑 Full key length:', supabaseAnonKey.length);

const supabase = createClient(supabaseUrl, supabaseAnonKey);

async function testDatabaseInsert() {
  console.log('🧪 Testing database insert with Node.js...');
  
  try {
    // Test 1: Simple connection test
    console.log('📡 Testing database connection...');
    const startTime = Date.now();
    
    const { data: connectionTest, error: connectionError } = await supabase
      .from('files')
      .select('count')
      .limit(1);
    
    const endTime = Date.now();
    console.log(`⏱️ Connection test took ${endTime - startTime}ms`);
    console.log('📡 Connection test result:', { connectionTest, connectionError });
    
    if (connectionError) {
      console.error('❌ Database connection failed:', connectionError);
      console.log('💡 This might mean:');
      console.log('   1. API key is invalid');
      console.log('   2. RLS policies are blocking access');
      console.log('   3. Table permissions are incorrect');
      return;
    }
    
    // Test 2: Your actual insert data
    console.log('📝 Testing your actual insert data...');
    const insertData = {
      unit_id: '522a7a8a-8af7-4f28-b010-ee34861b51df',
      uploader_id: '58de00fb-9e10-4f5c-9f12-116aee9151a6',
      title: 'token',
      description: '',
      file_url: 'https://xhwpzcqgjfhimxhozzxj.supabase.co/storage/v1/object/public/files/units/522a7a8a-8af7-4f28-b010-ee34861b51df/1773432389466_token',
      file_type: 'APPLICATION/PDF',
      file_size: 148356,
      category: 'NOTES',
      public_id: 'units/522a7a8a-8af7-4f28-b010-ee34861b51df/1773432389466_token',
      processing_status: 'completed',
      is_starred: false
    };
    
    console.log('📝 Insert data:', insertData);
    
    const insertStartTime = Date.now();
    const { data, error } = await supabase
      .from('files')
      .insert(insertData);
    
    const insertEndTime = Date.now();
    console.log(`⏱️ Insert took ${insertEndTime - insertStartTime}ms`);
    console.log('📊 Insert result:', { data, error });
    
    if (error) {
      console.error('❌ Insert failed:', error);
      console.log('💡 This might mean:');
      console.log('   1. RLS policy is blocking INSERT');
      console.log('   2. Foreign key constraint violation');
      console.log('   3. Required field missing');
      console.log('   4. Data type mismatch');
    } else {
      console.log('✅ Insert successful!');
    }
    
    // Test 3: Verify the insert
    console.log('🔍 Verifying the insert...');
    const verifyStartTime = Date.now();
    
    const { data: verifyData, error: verifyError } = await supabase
      .from('files')
      .select('*')
      .eq('title', 'token')
      .eq('unit_id', '522a7a8a-8af7-4f28-b010-ee34861b51df')
      .single();
    
    const verifyEndTime = Date.now();
    console.log(`⏱️ Verify took ${verifyEndTime - verifyStartTime}ms`);
    console.log('🔍 Verify result:', { verifyData, verifyError });
    
    if (verifyError) {
      console.error('❌ Verify failed:', verifyError);
    } else {
      console.log('✅ Record found in database!');
    }
    
    console.log('🎉 All tests completed!');
    
  } catch (error) {
    console.error('❌ Test failed:', error);
  }
}

// Test with timeout
async function testWithTimeout() {
  const timeout = 30000; // 30 seconds
  
  const testPromise = testDatabaseInsert();
  const timeoutPromise = new Promise((_, reject) => {
    setTimeout(() => reject(new Error('Test timed out after 30 seconds')), timeout);
  });
  
  try {
    await Promise.race([testPromise, timeoutPromise]);
  } catch (error) {
    console.error('❌ Test failed or timed out:', error);
  }
}

// Run the test
testWithTimeout();
