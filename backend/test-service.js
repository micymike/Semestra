const axios = require('axios');
const fs = require('fs');
const path = require('path');

const BASE_URL = 'http://localhost:3001';

class ServiceTester {
  constructor() {
    this.testResults = [];
  }

  async runTest(testName, testFn) {
    console.log(`\n🧪 Running test: ${testName}`);
    try {
      const result = await testFn();
      this.testResults.push({ name: testName, status: 'PASS', result });
      console.log(`✅ ${testName} - PASSED`);
      return result;
    } catch (error) {
      this.testResults.push({ name: testName, status: 'FAIL', error: error.message });
      console.log(`❌ ${testName} - FAILED: ${error.message}`);
      throw error;
    }
  }

  async testHealthCheck() {
    return this.runTest('Health Check', async () => {
      const response = await axios.get(`${BASE_URL}/file-extraction/health`);
      if (response.status !== 200) throw new Error('Health check failed');
      return response.data;
    });
  }

  async testEmbeddingGeneration() {
    return this.runTest('Single Embedding Generation', async () => {
      const testText = "This is a test document for embedding generation.";
      const response = await axios.post(`${BASE_URL}/embeddings/generate`, {
        text: testText,
        provider: 'azure'
      });
      
      if (response.status !== 200) throw new Error('Embedding generation failed');
      if (!response.data.data.embedding || !Array.isArray(response.data.data.embedding)) {
        throw new Error('Invalid embedding format');
      }
      
      console.log(`   📊 Embedding dimensions: ${response.data.data.dimensions}`);
      console.log(`   🔧 Provider: ${response.data.data.provider}`);
      
      return response.data;
    });
  }

  async testBatchEmbedding() {
    return this.runTest('Batch Embedding Generation', async () => {
      const testTexts = [
        "First test document for batch processing.",
        "Second test document with different content.",
        "Third document to test batch embedding functionality."
      ];
      
      const response = await axios.post(`${BASE_URL}/embeddings/generate-batch`, {
        texts: testTexts,
        provider: 'azure'
      });
      
      if (response.status !== 200) throw new Error('Batch embedding generation failed');
      if (!response.data.data.embeddings || response.data.data.embeddings.length !== testTexts.length) {
        throw new Error('Invalid batch embedding result');
      }
      
      console.log(`   📊 Generated ${response.data.data.count} embeddings`);
      console.log(`   📏 Dimensions: ${response.data.data.dimensions}`);
      
      return response.data;
    });
  }

  async testSimilarityCalculation() {
    return this.runTest('Similarity Calculation', async () => {
      // Generate two embeddings first
      const text1 = "Machine learning is a subset of artificial intelligence.";
      const text2 = "AI and machine learning are closely related technologies.";
      
      const embedding1Response = await axios.post(`${BASE_URL}/embeddings/generate`, {
        text: text1,
        provider: 'azure'
      });
      
      const embedding2Response = await axios.post(`${BASE_URL}/embeddings/generate`, {
        text: text2,
        provider: 'azure'
      });
      
      const embedding1 = embedding1Response.data.data.embedding;
      const embedding2 = embedding2Response.data.data.embedding;
      
      // Calculate similarity
      const response = await axios.get(`${BASE_URL}/embeddings/similarity`, {
        params: {
          embedding1: embedding1.join(','),
          embedding2: embedding2.join(',')
        }
      });
      
      if (response.status !== 200) throw new Error('Similarity calculation failed');
      
      const similarity = response.data.data.similarity;
      console.log(`   🔗 Similarity score: ${similarity.toFixed(4)}`);
      console.log(`   📝 Text 1: "${text1}"`);
      console.log(`   📝 Text 2: "${text2}"`);
      
      return response.data;
    });
  }

  async testFileProcessing() {
    return this.runTest('File Processing', async () => {
      // Create a test file
      const testContent = `
# Test Document

This is a comprehensive test document for file extraction and embedding.

## Introduction
This document contains various sections to test the text extraction capabilities.

## Main Content
Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor 
incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis 
nostrud exercitation ullamco laboris.

## Technical Information
- Machine Learning algorithms
- Natural Language Processing
- Document embedding techniques
- Vector similarity search

## Conclusion
This document serves as a test case for the file extraction service.
      `.trim();
      
      // Write test file
      const testFilePath = path.join(__dirname, 'temp', 'test-document.txt');
      const tempDir = path.dirname(testFilePath);
      
      if (!fs.existsSync(tempDir)) {
        fs.mkdirSync(tempDir, { recursive: true });
      }
      
      fs.writeFileSync(testFilePath, testContent);
      
      // For this test, we'll simulate a file URL (in real scenario, this would be from cloud storage)
      const mockFileData = {
        fileId: `test_${Date.now()}`,
        fileName: 'test-document.txt',
        fileUrl: 'https://example.com/test-document.txt', // Mock URL
        unitId: 'test-unit-123',
        mimeType: 'text/plain'
      };
      
      console.log(`   📄 Test file created: ${testFilePath}`);
      console.log(`   🆔 File ID: ${mockFileData.fileId}`);
      
      // Note: This test would require actual file upload to cloud storage
      // For now, we'll just validate the endpoint structure
      try {
        const response = await axios.post(`${BASE_URL}/file-extraction/process`, mockFileData);
        return response.data;
      } catch (error) {
        if (error.response?.status === 400 && error.response?.data?.error?.includes('download')) {
          console.log(`   ⚠️  Expected error (mock URL): ${error.response.data.error}`);
          return { note: 'File processing endpoint validated (mock URL expected to fail)' };
        }
        throw error;
      }
    });
  }

  async testProviderFallback() {
    return this.runTest('Provider Fallback', async () => {
      const testText = "Testing provider fallback mechanism.";
      
      // Test with different providers
      const providers = ['azure', 'openai', 'google', 'huggingface'];
      const results = {};
      
      for (const provider of providers) {
        try {
          const response = await axios.post(`${BASE_URL}/embeddings/generate`, {
            text: testText,
            provider
          });
          
          if (response.status === 200) {
            results[provider] = {
              status: 'success',
              dimensions: response.data.data.dimensions
            };
            console.log(`   ✅ ${provider}: ${response.data.data.dimensions} dimensions`);
          }
        } catch (error) {
          results[provider] = {
            status: 'failed',
            error: error.response?.data?.error || error.message
          };
          console.log(`   ❌ ${provider}: ${error.response?.data?.error || error.message}`);
        }
      }
      
      return results;
    });
  }

  async runAllTests() {
    console.log('🚀 Starting File Extraction & Embedding Service Tests\n');
    console.log('=' .repeat(60));
    
    try {
      await this.testHealthCheck();
      await this.testEmbeddingGeneration();
      await this.testBatchEmbedding();
      await this.testSimilarityCalculation();
      await this.testProviderFallback();
      await this.testFileProcessing();
      
    } catch (error) {
      console.log(`\n⚠️  Some tests failed, but continuing...`);
    }
    
    this.printSummary();
  }

  printSummary() {
    console.log('\n' + '=' .repeat(60));
    console.log('📊 TEST SUMMARY');
    console.log('=' .repeat(60));
    
    const passed = this.testResults.filter(r => r.status === 'PASS').length;
    const failed = this.testResults.filter(r => r.status === 'FAIL').length;
    
    console.log(`✅ Passed: ${passed}`);
    console.log(`❌ Failed: ${failed}`);
    console.log(`📈 Success Rate: ${((passed / this.testResults.length) * 100).toFixed(1)}%`);
    
    if (failed > 0) {
      console.log('\n❌ Failed Tests:');
      this.testResults
        .filter(r => r.status === 'FAIL')
        .forEach(r => console.log(`   - ${r.name}: ${r.error}`));
    }
    
    console.log('\n🎯 Test completed!');
  }
}

// Run tests if this file is executed directly
if (require.main === module) {
  const tester = new ServiceTester();
  tester.runAllTests().catch(console.error);
}

module.exports = ServiceTester;