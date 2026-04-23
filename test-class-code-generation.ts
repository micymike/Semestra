/**
 * Test file for class code generation logic
 * This file tests the generateClassCode function from class-creation-screen.tsx
 */

// Mock Supabase client for testing
const mockSupabase = {
  from: jest.fn(() => ({
    select: jest.fn(() => ({
      eq: jest.fn(() => ({
        single: jest.fn()
      }))
    }))
  }))
};

// Mock user data
const mockUser = {
  id: 'test-user-id',
  email: 'test@example.com'
};

// Constants from the original file
const MAX_GENERATION_ATTEMPTS = 10;
const POSTGRES_NOT_FOUND_CODE = 'PGRST116';
const COURSE_INITIALS_LENGTH = 2;
const YEAR_SUFFIX_LENGTH = 2;
const RANDOM_CODE_LETTERS = 3;
const RANDOM_CODE_NUMBERS = 3;
const FALLBACK_COURSE_INITIALS = 'XX';
const RETRY_DELAY_MS = 100;

// Copy of the generateClassCode function for testing
async function generateClassCode(courseName: string, intakeYear: string, user: any, supabaseClient: any) {
  // Input validation
  if (!courseName || !intakeYear || !user?.id) {
    throw new Error('Invalid input parameters for code generation');
  }
  
  // Validate course name format
  if (typeof courseName !== 'string' || courseName.trim().length === 0) {
    throw new Error('Invalid course name format');
  }
  
  // Validate intake year format
  if (!/^\d{4}$/.test(intakeYear)) {
    throw new Error('Invalid intake year format');
  }
  
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const numbers = '0123456789';
  
  // Extract course initials (handle both uppercase and lowercase)
  const cleanCourseName = courseName.toUpperCase().replace(/[^A-Z]/g, '');
  const courseInitials = cleanCourseName.slice(0, COURSE_INITIALS_LENGTH) || FALLBACK_COURSE_INITIALS;
  const randomLetter = letters.charAt(Math.floor(Math.random() * letters.length));
  
  // Use year suffix for last 2 digits + random third number
  const yearSuffix = intakeYear.slice(-YEAR_SUFFIX_LENGTH);
  const randomNumber = Math.floor(Math.random() * 10);
  
  let attempts = 0;
  
  while (attempts < MAX_GENERATION_ATTEMPTS) {
    let code = '';
    
    if (attempts === 0) {
      // First attempt: use semi-meaningful pattern
      code = `${courseInitials}${randomLetter}${yearSuffix}${randomNumber}`;
    } else {
      // Fallback: generate completely random code
      for (let i = 0; i < RANDOM_CODE_LETTERS; i++) {
        code += letters.charAt(Math.floor(Math.random() * letters.length));
      }
      for (let i = 0; i < RANDOM_CODE_NUMBERS; i++) {
        code += numbers.charAt(Math.floor(Math.random() * numbers.length));
      }
    }
    
    try {
      // Check if code exists using a simple query instead of insert-delete
      const { data: existingClass, error: checkError } = await supabaseClient
        .from('classes')
        .select('id')
        .eq('code', code)
        .single();
      
      if (checkError) {
        if (checkError.code === POSTGRES_NOT_FOUND_CODE) {
          // Code doesn't exist, we can use it
          return code;
        } else {
          // Other database error
          console.error('Database error during code generation:', checkError);
          throw new Error('Failed to generate class code due to database error');
        }
      }
      
      // Code exists, try again
      attempts++;
      if (attempts < MAX_GENERATION_ATTEMPTS) {
        // Add small delay to prevent rapid retries
        await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS));
      }
      
    } catch (error) {
      console.error('Error during code generation attempt:', error);
      attempts++;
      
      if (attempts >= MAX_GENERATION_ATTEMPTS) {
        throw new Error('Unable to generate unique class code. Please try again.');
      }
      
      // Add exponential backoff
      await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS * Math.pow(2, attempts)));
    }
  }
  
  throw new Error('Unable to generate unique class code. Please try again.');
}

// Test cases
async function runTests() {
  console.log('=== Class Code Generation Tests ===\n');
  
  // Test 1: Valid inputs with available code
  console.log('Test 1: Valid inputs with available code');
  try {
    // Mock successful response (code not found)
    mockSupabase.from.mockReturnValue({
      select: jest.fn(() => ({
        eq: jest.fn(() => ({
          single: jest.fn(() => Promise.resolve({
            data: null,
            error: { code: POSTGRES_NOT_FOUND_CODE }
          }))
        }))
      }))
    });
    
    const result = await generateClassCode('Computer Science', '2023', mockUser, mockSupabase);
    console.log('Result:', result);
    console.log('Status: PASS\n');
  } catch (error) {
    console.log('Error:', error.message);
    console.log('Status: FAIL\n');
  }
  
  // Test 2: Invalid course name
  console.log('Test 2: Invalid course name');
  try {
    await generateClassCode('', '2023', mockUser, mockSupabase);
    console.log('Status: FAIL - Should have thrown error\n');
  } catch (error) {
    console.log('Error:', error.message);
    console.log('Status: PASS\n');
  }
  
  // Test 3: Invalid intake year format
  console.log('Test 3: Invalid intake year format');
  try {
    await generateClassCode('Computer Science', '23', mockUser, mockSupabase);
    console.log('Status: FAIL - Should have thrown error\n');
  } catch (error) {
    console.log('Error:', error.message);
    console.log('Status: PASS\n');
  }
  
  // Test 4: Missing user ID
  console.log('Test 4: Missing user ID');
  try {
    await generateClassCode('Computer Science', '2023', { email: 'test@example.com' }, mockSupabase);
    console.log('Status: FAIL - Should have thrown error\n');
  } catch (error) {
    console.log('Error:', error.message);
    console.log('Status: PASS\n');
  }
  
  // Test 5: Course with special characters
  console.log('Test 5: Course with special characters');
  try {
    mockSupabase.from.mockReturnValue({
      select: jest.fn(() => ({
        eq: jest.fn(() => ({
          single: jest.fn(() => Promise.resolve({
            data: null,
            error: { code: POSTGRES_NOT_FOUND_CODE }
          }))
        }))
      }))
    });
    
    const result = await generateClassCode('Computer Science & Engineering', '2023', mockUser, mockSupabase);
    console.log('Result:', result);
    console.log('Status: PASS\n');
  } catch (error) {
    console.log('Error:', error.message);
    console.log('Status: FAIL\n');
  }
  
  // Test 6: Code already exists (collision handling)
  console.log('Test 6: Code already exists - collision handling');
  try {
    let callCount = 0;
    mockSupabase.from.mockReturnValue({
      select: jest.fn(() => ({
        eq: jest.fn(() => ({
          single: jest.fn(() => {
            callCount++;
            if (callCount === 1) {
              // First call: code exists
              return Promise.resolve({
                data: { id: 'existing-class' },
                error: null
              });
            } else {
              // Second call: code doesn't exist
              return Promise.resolve({
                data: null,
                error: { code: POSTGRES_NOT_FOUND_CODE }
              });
            }
          })
        }))
      }))
    });
    
    const result = await generateClassCode('Computer Science', '2023', mockUser, mockSupabase);
    console.log('Result:', result);
    console.log('Attempts made:', callCount);
    console.log('Status: PASS\n');
  } catch (error) {
    console.log('Error:', error.message);
    console.log('Status: FAIL\n');
  }
  
  // Test 7: Database error
  console.log('Test 7: Database error handling');
  try {
    mockSupabase.from.mockReturnValue({
      select: jest.fn(() => ({
        eq: jest.fn(() => ({
          single: jest.fn(() => Promise.resolve({
            data: null,
            error: { code: 'DATABASE_ERROR', message: 'Connection failed' }
          }))
        }))
      }))
    });
    
    await generateClassCode('Computer Science', '2023', mockUser, mockSupabase);
    console.log('Status: FAIL - Should have thrown error\n');
  } catch (error) {
    console.log('Error:', error.message);
    console.log('Status: PASS\n');
  }
  
  // Test 8: Maximum attempts reached
  console.log('Test 8: Maximum attempts reached');
  try {
    mockSupabase.from.mockReturnValue({
      select: jest.fn(() => ({
        eq: jest.fn(() => ({
          single: jest.fn(() => Promise.resolve({
            data: { id: 'existing-class' },
            error: null
          }))
        }))
      }))
    });
    
    await generateClassCode('Computer Science', '2023', mockUser, mockSupabase);
    console.log('Status: FAIL - Should have thrown error\n');
  } catch (error) {
    console.log('Error:', error.message);
    console.log('Status: PASS\n');
  }
  
  // Test 9: Course name with no letters
  console.log('Test 9: Course name with no letters');
  try {
    mockSupabase.from.mockReturnValue({
      select: jest.fn(() => ({
        eq: jest.fn(() => ({
          single: jest.fn(() => Promise.resolve({
            data: null,
            error: { code: POSTGRES_NOT_FOUND_CODE }
          }))
        }))
      }))
    });
    
    const result = await generateClassCode('123 & 456', '2023', mockUser, mockSupabase);
    console.log('Result:', result);
    console.log('Status: Should use XX fallback\n');
  } catch (error) {
    console.log('Error:', error.message);
    console.log('Status: FAIL\n');
  }
  
  // Test 10: Very short course name
  console.log('Test 10: Very short course name');
  try {
    mockSupabase.from.mockReturnValue({
      select: jest.fn(() => ({
        eq: jest.fn(() => ({
          single: jest.fn(() => Promise.resolve({
            data: null,
            error: { code: POSTGRES_NOT_FOUND_CODE }
          }))
        }))
      }))
    });
    
    const result = await generateClassCode('IT', '2023', mockUser, mockSupabase);
    console.log('Result:', result);
    console.log('Status: PASS\n');
  } catch (error) {
    console.log('Error:', error.message);
    console.log('Status: FAIL\n');
  }
  
  console.log('=== Test Complete ===');
}

// Performance test
async function performanceTest() {
  console.log('\n=== Performance Test ===');
  console.log('Testing code generation speed with 100 iterations...\n');
  
  const startTime = Date.now();
  const promises = [];
  
  mockSupabase.from.mockReturnValue({
    select: jest.fn(() => ({
      eq: jest.fn(() => ({
        single: jest.fn(() => Promise.resolve({
          data: null,
          error: { code: POSTGRES_NOT_FOUND_CODE }
        }))
      }))
    }))
  });
  
  for (let i = 0; i < 100; i++) {
    promises.push(generateClassCode(`Course ${i}`, '2023', mockUser, mockSupabase));
  }
  
  try {
    const results = await Promise.all(promises);
    const endTime = Date.now();
    const duration = endTime - startTime;
    
    console.log(`Generated ${results.length} codes in ${duration}ms`);
    console.log(`Average time per code: ${(duration / results.length).toFixed(2)}ms`);
    console.log('Codes per second:', Math.round(results.length / (duration / 1000)));
    
    // Check for duplicates
    const uniqueCodes = new Set(results);
    console.log(`Unique codes: ${uniqueCodes.size} / ${results.length}`);
    console.log(`Duplicate rate: ${((results.length - uniqueCodes.size) / results.length * 100).toFixed(2)}%`);
    
  } catch (error) {
    console.log('Performance test failed:', error.message);
  }
}

// Run all tests
if (require.main === module) {
  runTests().then(() => {
    return performanceTest();
  }).then(() => {
    console.log('\nAll tests completed!');
  }).catch(error => {
    console.error('Test suite failed:', error);
  });
}

module.exports = {
  generateClassCode,
  runTests,
  performanceTest
};
