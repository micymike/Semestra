
const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = 'https://xhwpzcqgjfhimxhozzxj.supabase.co';
const supabaseKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

const supabase = createClient(supabaseUrl, supabaseKey || '');

const UNIT_CLASS_IDS = [
  'ff5df27b-e297-4490-8363-a157ee87e5ff',
  '72d50014-4eaf-45c2-ac14-ee0e960ec599',
  '780729c0-c02a-460a-a171-4f67f302af21'
];

async function checkSpecificData() {
  console.log('--- Checking Classes for Unit class_ids ---');
  const { data: classes, error: classError } = await supabase
    .from('classes')
    .select('id, name, course_name, created_by')
    .in('id', UNIT_CLASS_IDS);
  
  if (classError) console.error('Class error:', classError);
  else {
    console.log(`Found ${classes?.length || 0} matching classes.`);
    classes?.forEach(c => console.log(c));
  }

  console.log('\n--- Checking Student Academic Info ---');
  const { data: academic, error: acadError } = await supabase
    .from('student_academic_info')
    .select('*');
  
  if (acadError) console.error('Academic info error:', acadError);
  else {
    console.log(`Found ${academic?.length || 0} academic info records.`);
    academic?.forEach(a => console.log(a));
  }

  console.log('\n--- Checking Units for these classes ---');
  const { data: units, error: unitError } = await supabase
    .from('units')
    .select('*')
    .in('class_id', UNIT_CLASS_IDS);
  
  if (unitError) console.error('Unit error:', unitError);
  else {
    console.log(`Found ${units?.length || 0} units for these classes.`);
    units?.forEach(u => console.log(u));
  }
}

checkSpecificData();
