import { fileExtractionService } from '../lib/file-extraction-service';

async function testFileExtractionService() {
  console.log('🧪 Testing File Extraction Service...\n');

  // Test 1: Health Check
  console.log('1. Testing health check...');
  const healthResult = await fileExtractionService.healthCheck();
  console.log('Health check result:', healthResult);
  
  if (!healthResult.success) {
    console.error('❌ Service is not healthy. Make sure the service is running on port 3001');
    return;
  }
  
  console.log('✅ Service is healthy\n');

  // Test 2: Generate Embedding
  console.log('2. Testing embedding generation...');
  const embeddingResult = await fileExtractionService.generateEmbedding({
    text: 'This is a test document about machine learning and artificial intelligence.',
    provider: 'openai'
  });
  
  if (embeddingResult.success && embeddingResult.data) {
    console.log('✅ Embedding generated successfully');
    console.log(`Dimensions: ${embeddingResult.data.dimensions}`);
    console.log(`Provider: ${embeddingResult.data.provider}`);
    console.log(`First 5 values: [${embeddingResult.data.embedding.slice(0, 5).join(', ')}...]`);
  } else {
    console.error('❌ Failed to generate embedding:', embeddingResult.error);
  }
  
  console.log('\n');

  // Test 3: Batch Embeddings
  console.log('3. Testing batch embedding generation...');
  const batchResult = await fileExtractionService.generateBatchEmbeddings([
    'First test document',
    'Second test document',
    'Third test document'
  ]);
  
  if (batchResult.success && batchResult.data) {
    console.log('✅ Batch embeddings generated successfully');
    console.log(`Count: ${batchResult.data.count}`);
    console.log(`Dimensions: ${batchResult.data.dimensions}`);
  } else {
    console.error('❌ Failed to generate batch embeddings:', batchResult.error);
  }
  
  console.log('\n');

  // Test 4: Similarity Calculation (if embeddings were generated)
  if (embeddingResult.success && embeddingResult.data && batchResult.success && batchResult.data) {
    console.log('4. Testing similarity calculation...');
    const similarityResult = await fileExtractionService.calculateSimilarity(
      embeddingResult.data.embedding,
      batchResult.data.embeddings[0]
    );
    
    if (similarityResult.success && similarityResult.data) {
      console.log('✅ Similarity calculated successfully');
      console.log(`Similarity score: ${similarityResult.data.similarity}`);
    } else {
      console.error('❌ Failed to calculate similarity:', similarityResult.error);
    }
  }

  console.log('\n🎉 Test completed!');
}

// Run the test
testFileExtractionService().catch(console.error);