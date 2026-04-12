// Debug script to check enrollment status
// Run this with: node debug-enrollment-check.js

const { createClient } = require('@supabase/supabase-js');

// Use service role key for database access without authentication
const supabase = createClient(
  'https://xhwpzcqgjfhimxhozzxj.supabase.co',
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhod3B6Y3FnamZoaW14aG96enhqIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3MTE0NDA3MCwiZXhwIjoyMDg2NzIwMDcwfQ.XLo3IC9AH3x31H7LCPU9QPORITfpZh6IO_sMawFhfEg',
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  }
);

async function checkEnrollmentStatus() {
  console.log('=== ENROLLMENT DEBUG CHECK ===');
  
  try {
    // Get user by email directly from auth.users
    const { data: users, error: userError } = await supabase
      .from('auth.users')
      .select('id, email')
      .eq('email', 'mosesmichael878@gmail.com')
      .single();
    
    if (userError || !users) {
      console.log('User not found in auth.users table');
      return;
    }
    
    const user = users;
    console.log('Current user:', user.email);
    console.log('User ID:', user.id);
    
    // Check enrollments table
    console.log('\n--- ENROLLMENTS TABLE ---');
    const { data: enrollments, error: enrollmentsError } = await supabase
      .from('enrollments')
      .select('*')
      .eq('user_id', user.id);
    
    if (enrollmentsError) {
      console.log('Error checking enrollments:', enrollmentsError);
    } else {
      console.log(`Found ${enrollments.length} enrollment records:`);
      enrollments.forEach((enrollment, index) => {
        console.log(`  ${index + 1}. ID: ${enrollment.id}, Unit: ${enrollment.unit_id}, Role: ${enrollment.role}, Active: ${enrollment.is_active}`);
      });
    }
    
    // Check classes table (for class reps)
    console.log('\n--- CLASSES TABLE ---');
    const { data: classes, error: classesError } = await supabase
      .from('classes')
      .select('*')
      .eq('created_by', user.id);
    
    if (classesError) {
      console.log('Error checking classes:', classesError);
    } else {
      console.log(`Found ${classes.length} class records:`);
      classes.forEach((cls, index) => {
        console.log(`  ${index + 1}. ID: ${cls.id}, Code: ${cls.code}, Name: ${cls.name}`);
      });
    }
    
    // Check units table
    console.log('\n--- UNITS TABLE ---');
    const { data: units, error: unitsError } = await supabase
      .from('units')
      .select('*')
      .eq('created_by', user.id);
    
    if (unitsError) {
      console.log('Error checking units:', unitsError);
    } else {
      console.log(`Found ${units.length} unit records:`);
      units.forEach((unit, index) => {
        console.log(`  ${index + 1}. ID: ${unit.id}, Code: ${unit.code}, Name: ${unit.name}, Class ID: ${unit.class_id}`);
      });
    }
    
    // Check unit_enrollments table
    console.log('\n--- UNIT_ENROLLMENTS TABLE ---');
    const { data: unitEnrollments, error: unitEnrollmentsError } = await supabase
      .from('unit_enrollments')
      .select('*')
      .eq('user_id', user.id);
    
    if (unitEnrollmentsError) {
      console.log('Error checking unit_enrollments:', unitEnrollmentsError);
    } else {
      console.log(`Found ${unitEnrollments.length} unit_enrollment records:`);
      unitEnrollments.forEach((ue, index) => {
        console.log(`  ${index + 1}. ID: ${ue.id}, Unit: ${ue.unit_id}, Role: ${ue.role}`);
      });
    }
    
    // Final summary
    console.log('\n=== SUMMARY ===');
    console.log('Enrollments found:', enrollments?.length || 0);
    console.log('Classes found:', classes?.length || 0);
    console.log('Units found:', units?.length || 0);
    console.log('Unit enrollments found:', unitEnrollments?.length || 0);
    
  } catch (error) {
    console.error('Debug script error:', error);
  }
}

checkEnrollmentStatus();
