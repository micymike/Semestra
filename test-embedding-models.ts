// HuggingFace Embedding Model Comparison Test
// Tests multiple models to find the best performing one for our use case
// No new files created - just testing existing models

import { HfInference } from '@huggingface/inference';

// API Keys
const HF_API_KEY = process.env.HF_API_KEY || process.env.HUGGINGFACE_API_KEY || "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";

// Models to test - selected for different characteristics
const MODELS_TO_TEST = [
  {
    name: "BAAI/bge-small-en-v1.5",
    description: "Current model - good balance of speed and quality",
    dimensions: 384,
    expectedQuality: "Good"
  },
  {
    name: "sentence-transformers/all-MiniLM-L6-v2", 
    description: "Popular general purpose model",
    dimensions: 384,
    expectedQuality: "Good"
  },
  {
    name: "sentence-transformers/all-mpnet-base-v2",
    description: "Microsoft model - good for semantic search",
    dimensions: 768,
    expectedQuality: "Very Good"
  },
  {
    name: "thenlper/gte-small",
    description: "General Text Embeddings - fast and efficient",
    dimensions: 384,
    expectedQuality: "Good"
  },
  {
    name: "facebook/dpr-ctx_encoder-single-ms-marco",
    description: "Document retrieval focused",
    dimensions: 768,
    expectedQuality: "Excellent for retrieval"
  }
];

class ModelTester {
  private hfClient: HfInference;
  private testQueries = [
    "What is machine learning?",
    "How does photosynthesis work?",
    "Explain neural networks",
    "What are the benefits of React Native?",
    "How to implement vector databases?",
    "Database migration strategies",
    "Academic period management systems"
  ];

  constructor() {
    this.hfClient = new HfInference(HF_API_KEY);
  }

  // Helper to extract embedding from HuggingFace response
  private extractEmbedding(response: any): number[] {
    if (Array.isArray(response)) {
      if (response.length > 0 && response[0]) {
        return Array.isArray(response[0]) ? response[0] : [response[0]];
      }
    } else if (response && typeof response === 'object') {
      return Array.isArray(response) ? response : [response];
    }
    return [];
  }

  async testModel(modelConfig: any): Promise<{
    model: string;
    success: boolean;
    avgTime: number;
    dimensions: number;
    error?: string;
    sampleResult?: number[];
  }> {
    console.log(`\n🧪 Testing model: ${modelConfig.name}`);
    console.log(`📝 Description: ${modelConfig.description}`);
    console.log(`📏 Expected dimensions: ${modelConfig.dimensions}`);
    
    const results = {
      times: [] as number[],
      success: 0,
      errors: [] as string[]
    };

    for (let i = 0; i < this.testQueries.length; i++) {
      const query = this.testQueries[i];
      
      try {
        const startTime = Date.now();
        
        const response = await this.hfClient.featureExtraction({
          model: modelConfig.name,
          inputs: [query],
        });

        const endTime = Date.now();
        const timeTaken = endTime - startTime;
        results.times.push(timeTaken);

        // Extract embedding using helper
        const embedding = this.extractEmbedding(response);

        if (embedding.length > 0) {
          results.success++;
          console.log(`  ✅ Query ${i + 1}: ${embedding.length}D, ${timeTaken}ms`);
        } else {
          results.errors.push(`Empty embedding for query ${i + 1}`);
          console.log(`  ❌ Query ${i + 1}: Empty embedding`);
        }

        // Rate limiting
        if (i < this.testQueries.length - 1) {
          await new Promise(resolve => setTimeout(resolve, 500));
        }

      } catch (error: any) {
        results.errors.push(`Query ${i + 1}: ${error.message}`);
        console.log(`  ❌ Query ${i + 1}: ${error.message}`);
      }
    }

    const avgTime = results.times.reduce((a, b) => a + b, 0) / results.times.length;
    const successRate = (results.success / this.testQueries.length) * 100;

    console.log(`📊 Results for ${modelConfig.name}:`);
    console.log(`  Success rate: ${successRate}% (${results.success}/${this.testQueries.length})`);
    console.log(`  Average time: ${avgTime.toFixed(0)}ms`);
    console.log(`  Errors: ${results.errors.length}`);

    // Test with a sample query to get dimensions
    let sampleResult: number[] | undefined;
    try {
      const sampleResponse = await this.hfClient.featureExtraction({
        model: modelConfig.name,
        inputs: ["test query"],
      });
      
      sampleResult = this.extractEmbedding(sampleResponse);
    } catch (e) {
      // Ignore sample error
    }

    return {
      model: modelConfig.name,
      success: successRate >= 80, // Consider successful if 80%+ queries work
      avgTime,
      dimensions: sampleResult?.length || 0,
      error: results.errors.length > 0 ? results.errors.join('; ') : undefined,
      sampleResult
    };
  }

  async runComparison(): Promise<void> {
    console.log('🚀 Starting HuggingFace Embedding Model Comparison\n');
    console.log('📋 Testing models for semantic search and RAG functionality\n');

    const results = [];

    for (const modelConfig of MODELS_TO_TEST) {
      try {
        const result = await this.testModel(modelConfig);
        results.push(result);
        
        console.log('\n' + '='.repeat(60));
        
      } catch (error: any) {
        console.error(`❌ Failed to test ${modelConfig.name}:`, error.message);
        results.push({
          model: modelConfig.name,
          success: false,
          avgTime: 0,
          dimensions: 0,
          error: error.message
        });
      }
    }

    // Summary and recommendations
    console.log('\n🏁 MODEL COMPARISON SUMMARY');
    console.log('='.repeat(60));

    const successfulModels = results.filter(r => r.success);
    const failedModels = results.filter(r => !r.success);

    if (successfulModels.length > 0) {
      console.log('\n✅ SUCCESSFUL MODELS:');
      successfulModels.forEach(model => {
        console.log(`  🎯 ${model.model}`);
        console.log(`     Dimensions: ${model.dimensions}D`);
        console.log(`     Speed: ${model.avgTime.toFixed(0)}ms avg`);
        console.log(`     Status: ✅ Ready for production`);
      });

      // Find best model based on speed and dimensions balance
      const bestModel = successfulModels.reduce((best, current) => {
        const currentScore = this.calculateModelScore(current);
        const bestScore = this.calculateModelScore(best);
        return currentScore > bestScore ? current : best;
      });

      console.log('\n🏆 RECOMMENDED MODEL:');
      console.log(`  🥇 ${bestModel.model}`);
      console.log(`     Dimensions: ${bestModel.dimensions}D`);
      console.log(`     Speed: ${bestModel.avgTime.toFixed(0)}ms avg`);
      console.log(`     Score: ${this.calculateModelScore(bestModel).toFixed(2)}`);
      console.log('\n💡 Recommendation: Use this model in production');

      // Update the huggingface-embeddings.ts file with recommended model
      console.log('\n📝 To update your production model:');
      console.log('   1. Update EMBEDDING_MODEL in lib/huggingface-embeddings.ts');
      console.log(`   2. Change to: "${bestModel.model}"`);
      console.log(`   3. Update dimensions comment to: ${bestModel.dimensions}D`);

    } else {
      console.log('\n❌ NO MODELS WORKED');
      console.log('All models failed. Check:');
      console.log('  • API key configuration');
      console.log('  • Network connectivity');
      console.log('  • Rate limits');
      console.log('  • Model availability');
    }

    if (failedModels.length > 0) {
      console.log('\n⚠️  FAILED MODELS:');
      failedModels.forEach(model => {
        console.log(`  ❌ ${model.model}: ${model.error}`);
      });
    }
  }

  private calculateModelScore(model: any): number {
    // Score based on speed (lower is better) and success
    // Normalize speed: 1000ms = 0 points, 0ms = 100 points
    const speedScore = Math.max(0, 100 - (model.avgTime / 10));
    
    // Dimension score: prefer standard dimensions (384, 768)
    const dimensionScore = model.dimensions === 384 ? 50 : 
                         model.dimensions === 768 ? 45 : 30;
    
    return speedScore + dimensionScore;
  }
}

// Run the comparison
async function runModelTest() {
  const tester = new ModelTester();
  await tester.runComparison();
}

// Execute if run directly
if (require.main === module) {
  runModelTest().catch(console.error);
}

export { ModelTester, runModelTest };

