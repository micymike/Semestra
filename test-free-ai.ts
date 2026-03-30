// Test script for free AI providers
import { freeAIProviders } from './lib/free-ai-providers';

async function testFreeAI() {
  console.log('🧪 Testing Free AI Providers...');
  
  try {
    // Test DeepSeek-R1
    console.log('\n📝 Testing DeepSeek-R1...');
    const response1 = await freeAIProviders.chatCompletion([
      { role: 'system', content: 'You are a helpful AI assistant.' },
      { role: 'user', content: 'What is the capital of France? Answer briefly.' }
    ], 'general');
    
    console.log('✅ DeepSeek-R1 Response:', response1.choices[0].message.content);
    
    // Test Groq
    console.log('\n⚡ Testing Groq Llama-3.3-70B...');
    const response2 = await freeAIProviders.chatCompletion([
      { role: 'system', content: 'You are a helpful AI assistant.' },
      { role: 'user', content: 'Explain photosynthesis in one sentence.' }
    ], 'explain');
    
    console.log('✅ Groq Response:', response2.choices[0].message.content);
    
    // Test health check
    console.log('\n🏥 Testing provider health...');
    const health = await freeAIProviders.healthCheck();
    console.log('✅ Health Status:', health);
    
    // Test provider stats
    console.log('\n📊 Provider stats:');
    console.log(freeAIProviders.getProviderStats());
    
  } catch (error) {
    console.error('❌ Test failed:', error);
  }
}

testFreeAI();
