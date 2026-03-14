import { supabase } from './lib/supabase-client';

// Test function to isolate database insertion issues
export const testDatabaseInsert = async () => {
  console.log('🧪 Testing database insert isolation...');
  
  try {
    // Test 1: Simple connection test
    console.log('📡 Testing database connection...');
    const { data: connectionTest, error: connectionError } = await supabase
      .from('files')
      .select('count')
      .limit(1);
    
    console.log('📡 Connection test result:', { connectionTest, connectionError });
    
    if (connectionError) {
      console.error('❌ Database connection failed:', connectionError);
      return;
    }
    
    // Test 2: Minimal insert (just required fields)
    console.log('📝 Testing minimal insert...');
    const minimalInsertData = {
      unit_id: '522a7a8a-8af7-4f28-b010-ee34861b51df',
      uploader_id: '58de00fb-9e10-4f5c-9f12-116aee9151a6',
      title: 'Test File',
      file_url: 'https://test.com/file.pdf',
      file_type: 'PDF',
      file_size: 1000,
      category: 'NOTES',
      public_id: 'test/path',
      processing_status: 'completed',
      is_starred: false
    };
    
    console.log('📝 Minimal insert data:', minimalInsertData);
    
    const startTime = Date.now();
    const { data: minimalResult, error: minimalError } = await supabase
      .from('files')
      .insert(minimalInsertData);
    
    const endTime = Date.now();
    console.log(`⏱️ Minimal insert took ${endTime - startTime}ms`);
    console.log('📊 Minimal insert result:', { minimalResult, minimalError });
    
    if (minimalError) {
      console.error('❌ Minimal insert failed:', minimalError);
      return;
    }
    
    // Test 3: Full insert (your actual data)
    console.log('📝 Testing full insert with actual data...');
    const fullInsertData = {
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
    
    console.log('📝 Full insert data:', fullInsertData);
    
    const fullStartTime = Date.now();
    const { data: fullResult, error: fullError } = await supabase
      .from('files')
      .insert(fullInsertData);
    
    const fullEndTime = Date.now();
    console.log(`⏱️ Full insert took ${fullEndTime - fullStartTime}ms`);
    console.log('📊 Full insert result:', { fullResult, fullError });
    
    if (fullError) {
      console.error('❌ Full insert failed:', fullError);
      return;
    }
    
    // Test 4: Insert with select
    console.log('📝 Testing insert with select...');
    const selectStartTime = Date.now();
    const { data: selectResult, error: selectError } = await supabase
      .from('files')
      .insert(fullInsertData)
      .select('id')
      .single();
    
    const selectEndTime = Date.now();
    console.log(`⏱️ Insert with select took ${selectEndTime - selectStartTime}ms`);
    console.log('📊 Select result:', { selectResult, selectError });
    
    if (selectError) {
      console.error('❌ Insert with select failed:', selectError);
    }
    
    console.log('✅ All database tests completed!');
    
  } catch (error) {
    console.error('❌ Database test failed:', error);
  }
};

// Test function to check RLS policies
export const testRLSPolicies = async () => {
  console.log('🔐 Testing RLS policies...');
  
  try {
    // Test if we can read from files table
    const { data: readTest, error: readError } = await supabase
      .from('files')
      .select('*')
      .limit(1);
    
    console.log('📖 Read test result:', { readTest, readError });
    
    // Test if we can insert without required fields
    const { data: insertTest, error: insertError } = await supabase
      .from('files')
      .insert({
        title: 'RLS Test',
        file_url: 'https://test.com'
      });
    
    console.log('📝 Insert test result:', { insertTest, insertError });
    
  } catch (error) {
    console.error('❌ RLS test failed:', error);
  }
};
