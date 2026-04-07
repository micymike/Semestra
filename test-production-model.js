// Test Current Production Model with Correct HuggingFace API Endpoint
// Focuses on testing BAAI/bge-small-en-v1.5 with the correct API endpoint
// No new files created - uses existing infrastructure

const { HfInference } = require('@huggingface/inference');

// API Keys
const HF_API_KEY = process.env.HF_API_KEY || process.env.HUGGINGFACE_API_KEY || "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";

// Current production model
const CURRENT_MODEL = "BAAI/bge-small-en-v1.5";
const EXPECTED_DIMENSIONS = 384;

class ProductionModelTester {
  constructor() {
    this.hfClient = new HfInference(HF_API_KEY);
    
    // Test queries specific to your use case - academic/educational content
    this.testQueries = [
      "What is machine learning?",
      "How does neural network work?", 
      "Explain the concept of overfitting",
      "What are the benefits of React Native for mobile development?",
      "How to implement vector databases for semantic search?",
      "What is database migration and why is it important?",
      "Explain academic period management in educational systems",
      "How do embeddings work in RAG systems?",
      "What is the difference between supervised and unsupervised learning?",
      "How to optimize SQL queries for better performance?",
      "What are microservices and their advantages?",
      "Explain the concept of cohort-based academic tracking"
    ];
  }

  // Test single embedding with current production model using correct API endpoint
  async testSingleEmbedding(query, index) {
    try {
      console.log(`🧪 Testing query ${index + 1}: "${query}"`);
      
      const startTime = Date.now();
      
      // Test with the correct HuggingFace Router API endpoint
      const response = await fetch(`https://router.huggingface.co/hf-inference/models/${CURRENT_MODEL}`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${HF_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          inputs: query,
        }),
      });

      const endTime = Date.now();
      const timeTaken = endTime - startTime;

      if (!response.ok) {
        const errorText = await response.text();
        console.log(`  ❌ API Error (${response.status}): ${errorText}`);
        return {
          success: false,
          dimensions: 0,
          time: timeTaken,
          query,
          embedding: null,
          error: `API Error (${response.status}): ${errorText}`
        };
      }

      const data = await response.json();
      console.log(`  📊 Response type: ${typeof data}, isArray: ${Array.isArray(data)}`);

      // Handle different response formats from HuggingFace
      let embedding = [];
      if (Array.isArray(data)) {
        if (data.length > 0 && Array.isArray(data[0])) {
          embedding = data[0]; // First embedding if multiple
        } else if (data.length > 0 && typeof data[0] === 'number') {
          embedding = data; // Direct array of numbers
        }
      } else if (data && typeof data === 'object') {
        // Check if it's a single embedding object
        if (Array.isArray(data.embeddings)) {
          embedding = data.embeddings[0] || data.embeddings;
        }
      }

      if (embedding.length > 0) {
        console.log(`  ✅ Success: ${embedding.length}D, ${timeTaken}ms`);
        
        // Test vector properties
        if (embedding && Array.isArray(embedding)) {
          console.log(`  📊 Vector stats:`);
          console.log(`     Dimensions: ${embedding.length}`);
          console.log(`     Sample values: [${embedding.slice(0, 3).join(', ')}, ...]`);
          
          // Calculate magnitude properly
          const magnitude = Math.sqrt(embedding.reduce((sum, val) => sum + val * val, 0));
          console.log(`     Magnitude: ${magnitude.toFixed(2)}`);
          
          // Validate dimensions
          if (embedding.length === EXPECTED_DIMENSIONS) {
            console.log(`  ✅ Dimensions correct: ${embedding.length}D`);
          } else {
            console.log(`  ⚠️  Unexpected dimensions: ${embedding.length}D (expected ${EXPECTED_DIMENSIONS}D)`);
          }
        }
        
        return {
          success: true,
          dimensions: embedding.length,
          time: timeTaken,
          query,
          embedding: embedding
        };
      } else {
        console.log(`  ❌ Failed: Empty embedding or unexpected format`);
        return {
          success: false,
          dimensions: 0,
          time: timeTaken,
          query,
          embedding: null,
          error: 'Empty embedding or unexpected format'
        };
      }

    } catch (error) {
      console.log(`  ❌ Error: ${error.message}`);
      return {
        success: false,
        dimensions: 0,
        time: timeTaken,
        query,
        embedding: null,
        error: error.message
      };
    }
  }

  // Comprehensive test of current model with correct endpoint
  async runProductionTest() {
    console.log('🚀 Testing Production Model with Correct API Endpoint');
    console.log(`📋 Verifying BAAI/bge-small-en-v1.5 with https://router.huggingface.co/hf-inference/models/${CURRENT_MODEL}\n`);

    let successCount = 0;
    let totalQueries = this.testQueries.length;
    let totalTime = 0;
    let errors = [];

    // Test individual queries
    console.log('\n📝 Individual Query Tests:');
    for (let i = 0; i < this.testQueries.length; i++) {
      const result = await this.testSingleEmbedding(this.testQueries[i], i + 1);
      
      if (result.success) {
        successCount++;
        totalTime += result.time;
      } else {
        errors.push(result.error || 'Unknown error');
      }

      // Rate limiting
      if (i < this.testQueries.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 300));
      }
    }

    // Summary
    const successRate = (successCount / totalQueries) * 100;
    const avgTime = totalTime / successCount;

    console.log('\n🏁 PRODUCTION MODEL TEST SUMMARY');
    console.log('='.repeat(50));
    console.log(`Model: ${CURRENT_MODEL}`);
    console.log(`API Endpoint: https://router.huggingface.co/hf-inference/models/${CURRENT_MODEL}`);
    console.log(`Expected Dimensions: ${EXPECTED_DIMENSIONS}D`);
    console.log(`Queries Tested: ${totalQueries}`);
    console.log(`Successful Queries: ${successCount}`);
    console.log(`Success Rate: ${successRate.toFixed(1)}%`);
    console.log(`Average Response Time: ${avgTime.toFixed(0)}ms`);
    console.log(`Total Test Time: ${totalTime}ms`);

    if (errors.length > 0) {
      console.log('\n❌ Errors Encountered:');
      errors.forEach((error, index) => {
        console.log(`  ${index + 1}. ${error}`);
      });
    }

    // Performance assessment
    console.log('\n📊 Performance Assessment:');
    if (successRate >= 95 && avgTime <= 600) {
      console.log('  🟢 EXCELLENT: Model is performing exceptionally well');
    } else if (successRate >= 90 && avgTime <= 800) {
      console.log('  🟡 GOOD: Model is performing well');
    } else if (successRate >= 80 && avgTime <= 1000) {
      console.log('  🟠 OK: Model is performing adequately');
    } else {
      console.log('  🔴 POOR: Model needs optimization');
    }

    console.log('\n💡 Recommendations:');
    if (successRate >= 95) {
      console.log('  ✅ Model is ready for production');
      console.log('  ✅ API endpoint is correct');
      console.log('  ✅ No changes needed');
    } else if (successRate >= 90) {
      console.log('  ⚠️  Monitor performance closely');
      console.log('  🔄 Consider fallback models if issues persist');
    } else {
      console.log('  ❌ Consider model optimization or replacement');
      console.log('  🔄 Test alternative models from comparison');
    }

    return {
      model: CURRENT_MODEL,
      successRate,
      avgTime,
      totalQueries,
      successCount,
      errors
    };
  }
}

// Run the production test
async function testCurrentModel() {
  const tester = new ProductionModelTester();
  const results = await tester.runProductionTest();
  return results;
}

// Execute if run directly
if (require.main === module) {
  testCurrentModel().catch(console.error);
}

module.exports = { testCurrentModel, ProductionModelTester };
