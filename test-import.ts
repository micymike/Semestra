// Test import to debug the issue
import { AcademicConfigService, AcademicConfig, AcademicYear, StudentAcademicInfo } from './lib/academic-config-service';

console.log('AcademicConfigService:', AcademicConfigService);
console.log('AcademicConfig:', AcademicConfig);
console.log('AcademicYear:', AcademicYear);
console.log('StudentAcademicInfo:', StudentAcademicInfo);

// Test calling the method
async function test() {
  try {
    const result = await AcademicConfigService.getAcademicConfig('test-id');
    console.log('Result:', result);
  } catch (error) {
    console.error('Error:', error);
  }
}

test();
