// Simple test using the working HuggingFace approach
import { HfInference } from '@huggingface/inference';

const HF_API_KEY = process.env.HF_API_KEY || process.env.HUGGINGFACE_API_KEY || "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";

async function testSimpleFreeAI() {
  console.log('🧪 Testing Simple Free AI (HuggingFace)...');
  
  try {
    const hfClient = new HfInference(HF_API_KEY);
    
    console.log('\n📝 Testing DeepSeek-R1...');
    const response = await hfClient.chatCompletion({
      model: "deepseek-ai/DeepSeek-R1",
      messages: [
        { role: 'system', content: 'You are a helpful AI assistant.' },
        { role: 'user', content: 'What is the capital of France? Answer briefly.' }
      ],
      max_tokens: 200,
      temperature: 0.7,
    });
    
    console.log('✅ Response:', response.choices[0].message.content);
    console.log('📊 Usage:', response.usage);
    
  } catch (error) {
    console.error('❌ Test failed:', error);
  }
}

testSimpleFreeAI();
