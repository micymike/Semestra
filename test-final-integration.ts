// Test final integration with queryAI function
import { queryAI } from './lib/services/ai-service';

async function testFinalIntegration() {
  console.log('🧪 Testing Final Integration with queryAI...');
  
  try {
    // Test simple question
    console.log('\n📝 Testing simple question...');
    const response1 = await queryAI('What is the capital of France?', {
      unitName: 'Test Unit',
      courseName: 'Test Course',
      searchScope: ['notes'],
    });
    
    console.log('✅ Response 1:', response1);
    
    // Test encouragement intent
    console.log('\n💪 Testing encouragement intent...');
    const response2 = await queryAI('I\'m feeling overwhelmed with my studies', {
      unitName: 'Test Unit',
      courseName: 'Test Course',
      searchScope: ['notes'],
    });
    
    console.log('✅ Response 2:', response2);
    
    // Test explain intent
    console.log('\n🔍 Testing explain intent...');
    const response3 = await queryAI('Explain what photosynthesis is', {
      unitName: 'Biology 101',
      courseName: 'Science',
      searchScope: ['notes'],
    });
    
    console.log('✅ Response 3:', response3);
    
  } catch (error) {
    console.error('❌ Integration test failed:', error);
  }
}

testFinalIntegration();
