/**
 * Simple test runner for class code generation logic
 * Run with: node test-class-code-generation.js
 */

// Constants
const MAX_GENERATION_ATTEMPTS = 10;
const POSTGRES_NOT_FOUND_CODE = 'PGRST116';
const COURSE_INITIALS_LENGTH = 2;
const YEAR_SUFFIX_LENGTH = 2;
const RANDOM_CODE_LETTERS = 3;
const RANDOM_CODE_NUMBERS = 3;
const FALLBACK_COURSE_INITIALS = 'XX';
const RETRY_DELAY_MS = 100;

// Mock database for testing
class MockDatabase {
  constructor() {
    this.existingCodes = new Set();
  }
  
  async checkCodeExists(code) {
    // Simulate database delay
    await new Promise(resolve => setTimeout(resolve, 10));
    
    if (this.existingCodes.has(code)) {
      return { data: { id: 'existing-class' }, error: null };
    } else {
      return { data: null, error: { code: POSTGRES_NOT_FOUND_CODE } };
    }
  }
  
  addExistingCode(code) {
    this.existingCodes.add(code);
  }
  
  clear() {
    this.existingCodes.clear();
  }
}

// Mock user
const mockUser = {
  id: 'test-user-id',
  email: 'test@example.com'
};

// The code generation function (copied from the original)
async function generateClassCode(courseName, intakeYear, user, db) {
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
      // Check if code exists
      const result = await db.checkCodeExists(code);
      
      if (result.error) {
        if (result.error.code === POSTGRES_NOT_FOUND_CODE) {
          // Code doesn't exist, we can use it
          return code;
        } else {
          // Other database error
          console.error('Database error during code generation:', result.error);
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

// Test runner
async function runTest(testName, testFunction) {
  console.log(`\n--- ${testName} ---`);
  try {
    await testFunction();
    console.log('Status: PASS');
  } catch (error) {
    console.log('Error:', error.message);
    console.log('Status: FAIL');
  }
}

// Test cases
const tests = [
  {
    name: 'Valid inputs with available code',
    test: async () => {
      const db = new MockDatabase();
      const result = await generateClassCode('Computer Science', '2023', mockUser, db);
      console.log('Generated code:', result);
      
      if (result.length !== 6) throw new Error('Code should be 6 characters');
      if (!/^[A-Z0-9]+$/.test(result)) throw new Error('Code should only contain uppercase letters and numbers');
    }
  },
  
  {
    name: 'Invalid course name',
    test: async () => {
      const db = new MockDatabase();
      await generateClassCode('', '2023', mockUser, db);
      throw new Error('Should have thrown error for empty course name');
    }
  },
  
  {
    name: 'Invalid intake year format',
    test: async () => {
      const db = new MockDatabase();
      await generateClassCode('Computer Science', '23', mockUser, db);
      throw new Error('Should have thrown error for invalid year format');
    }
  },
  
  {
    name: 'Missing user ID',
    test: async () => {
      const db = new MockDatabase();
      await generateClassCode('Computer Science', '2023', { email: 'test@example.com' }, db);
      throw new Error('Should have thrown error for missing user ID');
    }
  },
  
  {
    name: 'Course with special characters',
    test: async () => {
      const db = new MockDatabase();
      const result = await generateClassCode('Computer Science & Engineering', '2023', mockUser, db);
      console.log('Generated code:', result);
      
      if (!result.startsWith('CS')) throw new Error('Should extract CS from course name');
    }
  },
  
  {
    name: 'Code collision handling',
    test: async () => {
      const db = new MockDatabase();
      
      // Pre-add a code to simulate collision
      db.addExistingCode('CSA231');
      
      const result = await generateClassCode('Computer Science', '2023', mockUser, db);
      console.log('Generated code after collision:', result);
      
      if (result === 'CSA231') throw new Error('Should have generated different code');
    }
  },
  
  {
    name: 'Course name with no letters',
    test: async () => {
      const db = new MockDatabase();
      const result = await generateClassCode('123 & 456', '2023', mockUser, db);
      console.log('Generated code:', result);
      
      if (!result.startsWith('XX')) throw new Error('Should use XX fallback for no letters');
    }
  },
  
  {
    name: 'Very short course name',
    test: async () => {
      const db = new MockDatabase();
      const result = await generateClassCode('IT', '2023', mockUser, db);
      console.log('Generated code:', result);
      
      if (!result.startsWith('IT')) throw new Error('Should use IT as initials');
    }
  },
  
  {
    name: 'Maximum attempts reached',
    test: async () => {
      const db = new MockDatabase();
      
      // Add all possible codes to force failure
      for (let i = 0; i < 1000; i++) {
        db.addExistingCode(`CODE${i.toString().padStart(3, '0')}`);
      }
      
      await generateClassCode('Computer Science', '2023', mockUser, db);
      throw new Error('Should have failed after max attempts');
    }
  }
];

// Performance test
async function performanceTest() {
  console.log('\n=== Performance Test ===');
  console.log('Testing code generation speed with 100 iterations...\n');
  
  const db = new MockDatabase();
  const startTime = Date.now();
  const promises = [];
  
  for (let i = 0; i < 100; i++) {
    promises.push(generateClassCode(`Course ${i}`, '2023', mockUser, db));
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

// Main test runner
async function runAllTests() {
  console.log('=== Class Code Generation Tests ===');
  
  for (const test of tests) {
    await runTest(test.name, test.test);
  }
  
  await performanceTest();
  console.log('\n=== All Tests Complete ===');
}

// Run tests if this file is executed directly
if (require.main === module) {
  runAllTests().catch(error => {
    console.error('Test suite failed:', error);
    process.exit(1);
  });
}

module.exports = {
  generateClassCode,
  MockDatabase,
  runAllTests
};
