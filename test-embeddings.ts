// Test HuggingFace embeddings
import { hfEmbeddings } from './lib/huggingface-embeddings';

async function testEmbeddings() {
  console.log('🧪 Testing HuggingFace Embeddings...');
  
  try {
    // Test single embedding
    console.log('\n📝 Testing single embedding...');
    const embedding1 = await hfEmbeddings.generateEmbedding('What is the capital of France?');
    console.log('✅ Single embedding:', embedding1.slice(0, 5), '...dimension:', embedding1.length);
    
    // Test batch embeddings
    console.log('\n📦 Testing batch embeddings...');
    const texts = [
      'The capital of France is Paris',
      'Photosynthesis is how plants make food',
      'Machine learning uses neural networks'
    ];
    
    const embeddings = await hfEmbeddings.generateEmbeddings(texts);
    console.log('✅ Batch embeddings generated:', embeddings.length, 'texts');
    console.log('First embedding dimensions:', embeddings[0]?.slice(0, 5));
    
    // Test model info
    console.log('\n📊 Model info:');
    console.log(hfEmbeddings.getModelInfo());
    
  } catch (error) {
    console.error('❌ Embeddings test failed:', error);
  }
}

testEmbeddings();
