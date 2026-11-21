// Advanced Text Chunking - Implementation Examples & Tests
// Demonstrates all features: token-aware, semantic, hierarchical, scoring, compatibility

import { 
  TextChunker, 
  createTextChunker, 
  CHUNKING_PRESETS,
  LangChainAdapter,
  LlamaIndexAdapter,
  VectorDBUtils,
  ChunkStrategy,
  TokenizerType
} from '../lib/text-chunking';

// Sample academic paper text for testing
const ACADEMIC_PAPER = `
# Machine Learning in Healthcare: A Comprehensive Review

## Abstract
This paper presents a comprehensive review of machine learning applications in healthcare. We analyze current methodologies, challenges, and future directions. The integration of AI technologies has revolutionized diagnostic processes, treatment planning, and patient care management.

## Introduction
Healthcare systems worldwide face unprecedented challenges including rising costs, aging populations, and the need for personalized medicine. Machine learning offers promising solutions to these complex problems. Recent advances in deep learning, natural language processing, and computer vision have opened new possibilities for medical applications.

The application of machine learning in healthcare spans multiple domains:
- Diagnostic imaging and radiology
- Drug discovery and development
- Personalized treatment planning
- Predictive analytics for patient outcomes
- Electronic health record analysis

## Methodology
Our review methodology involved systematic analysis of peer-reviewed literature published between 2015-2024. We employed both quantitative and qualitative analysis techniques to identify trends and patterns in ML healthcare applications.

Data sources included PubMed, IEEE Xplore, and arXiv. We used natural language processing techniques to extract key insights from over 10,000 research papers.

## Results
The analysis reveals significant growth in ML healthcare applications. Key findings include:

1. Diagnostic accuracy improvements of 15-30% in radiology applications
2. Drug discovery time reduction by 40% through ML-assisted compound screening
3. Hospital readmission prediction accuracy of 85% or higher
4. Cost savings of $2.5M annually in hospitals implementing ML systems

## Discussion
These results demonstrate the transformative potential of machine learning in healthcare. However, challenges remain regarding data privacy, model interpretability, and regulatory compliance.

The integration of ML systems requires careful consideration of:
- Data quality and bias mitigation
- Clinician workflow integration
- Patient privacy and security
- Regulatory approval processes
- Ethical implications of AI decision-making

## Conclusion
Machine learning represents a paradigm shift in healthcare delivery. While challenges exist, the potential benefits for patient outcomes and system efficiency are substantial. Future research should focus on addressing current limitations and developing more robust, interpretable models.

## References
1. Smith et al. (2023). Deep Learning in Medical Imaging. Nature Medicine.
2. Johnson & Lee (2022). AI in Drug Discovery. Science Translational Medicine.
3. Brown et al. (2024). Predictive Analytics in Healthcare. New England Journal of Medicine.
`;

// Sample document for testing different strategies
const TECHNICAL_DOCUMENT = `
# API Documentation: Advanced Text Chunking System

## Overview
The Advanced Text Chunking System provides multiple strategies for processing documents in RAG applications. It supports token-aware chunking, semantic splitting, and hierarchical structures.

## Features

### Token-Aware Chunking
- OpenAI tokenizer support (GPT-4, text-embedding-3-large)
- Gemini tokenizer compatibility
- Configurable token limits and overlap

### Semantic Chunking
- Embedding-based similarity grouping
- Configurable similarity thresholds
- Automatic semantic boundary detection

### Hierarchical Processing
- Document structure preservation
- Parent-child chunk relationships
- Academic paper section detection

### Retrieval Optimization
- Chunk scoring based on multiple factors
- Vector database compatibility
- Metadata enrichment

## Usage Examples

### Basic Usage
\`\`\`typescript
import { createTextChunker, CHUNKING_PRESETS } from './text-chunking';

const chunker = createTextChunker('OPENAI');
const result = await chunker.chunkText(documentText, 'academic');
\`\`\`

### Advanced Configuration
\`\`\`typescript
const chunker = new TextChunker({
  strategy: 'hybrid',
  tokenizer: {
    type: 'openai',
    modelName: 'text-embedding-3-large',
    tokensPerChunk: 8192,
    chunkOverlap: 512
  },
  semantic: {
    enabled: true,
    similarityThreshold: 0.75,
    minSemanticSize: 200,
    maxSemanticSize: 2000
  },
  hierarchical: {
    enabled: true,
    preserveStructure: true,
    createParentChunks: true,
    maxParentSize: 4000
  }
});
\`\`\`

## Integration Examples

### Vector Database Integration
\`\`\`typescript
const chunks = await chunker.chunkText(document);
const vectors = VectorDBUtils.prepareForVectorDB(chunks, fileId);
const batches = VectorDBUtils.createUpsertBatch(chunks, 100, fileId);
\`\`\`

### LangChain Compatibility
\`\`\`typescript
const chunks = await chunker.chunkText(document);
const langchainDocs = LangChainAdapter.toLangChainDocuments(chunks);
\`\`\`

### LlamaIndex Compatibility
\`\`\`typescript
const chunks = await chunker.chunkText(document);
const llamaindexNodes = LlamaIndexAdapter.toLlamaIndexNodes(chunks);
\`\`\`
`;

// Test function to demonstrate all features
async function demonstrateAdvancedChunking() {
  console.log('🔥 Advanced Text Chunking System - Feature Demonstration\n');

  // Test different presets
  const presets = ['OPENAI', 'GEMINI', 'FAST', 'RESEARCH'] as const;
  
  for (const preset of presets) {
    console.log(`\n📋 Testing ${preset} preset:`);
    const chunker = createTextChunker(preset);
    
    const result = await chunker.chunkText(ACADEMIC_PAPER, 'academic');
    
    console.log(`  Strategy: ${result.metadata.strategy}`);
    console.log(`  Tokenizer: ${result.metadata.tokenizerUsed}`);
    console.log(`  Total chunks: ${result.totalChunks}`);
    console.log(`  Total tokens: ${result.metadata.totalTokens}`);
    console.log(`  Processing time: ${result.metadata.processingTime}ms`);
    console.log(`  Average chunk size: ${Math.round(result.averageChunkSize)} chars`);
    
    // Show first chunk details
    if (result.chunks.length > 0) {
      const firstChunk = result.chunks[0];
      console.log(`  First chunk: ${firstChunk.text.substring(0, 100)}...`);
      console.log(`  Token count: ${firstChunk.metadata.tokenCount}`);
      console.log(`  Retrieval score: ${firstChunk.metadata.retrievalScore?.toFixed(3)}`);
      console.log(`  Density: ${firstChunk.metadata.density.toFixed(4)}`);
      console.log(`  Complexity: ${firstChunk.metadata.complexity.toFixed(3)}`);
    }
  }

  // Test different strategies
  console.log('\n🎯 Testing different strategies:');
  const strategies: ChunkStrategy[] = ['token', 'semantic', 'hierarchical', 'hybrid'];
  
  for (const strategy of strategies) {
    const chunker = new TextChunker({
      strategy,
      tokenizer: {
        type: 'openai',
        modelName: 'text-embedding-3-large',
        tokensPerChunk: 1024,
        chunkOverlap: 128
      },
      semantic: {
        enabled: true,
        similarityThreshold: 0.7,
        minSemanticSize: 100,
        maxSemanticSize: 1000
      },
      hierarchical: {
        enabled: true,
        preserveStructure: true,
        levelHeaders: ['Abstract', 'Introduction', 'Methodology', 'Results', 'Discussion', 'Conclusion'],
        createParentChunks: true,
        maxParentSize: 2000
      },
      enableScoring: true,
      maxChunkSize: 1000,
      minChunkSize: 200,
      overlapSize: 100,
      respectParagraphs: true,
      respectSentences: true
    });

    const result = await chunker.chunkText(ACADEMIC_PAPER, 'academic');
    console.log(`  ${strategy}: ${result.totalChunks} chunks, ${result.metadata.totalTokens} tokens`);
  }

  // Test compatibility layers
  console.log('\n🔗 Testing compatibility layers:');
  
  const chunker = createTextChunker('OPENAI');
  const chunks = await chunker.chunkText(TECHNICAL_DOCUMENT, 'other');
  
  // LangChain compatibility
  const langchainDocs = LangChainAdapter.toLangChainDocuments(chunks.chunks);
  console.log(`  LangChain documents: ${langchainDocs.length}`);
  
  // LlamaIndex compatibility
  const llamaindexNodes = LlamaIndexAdapter.toLlamaIndexNodes(chunks.chunks);
  console.log(`  LlamaIndex nodes: ${llamaindexNodes.length}`);
  
  // Vector DB preparation
  const vectors = VectorDBUtils.prepareForVectorDB(chunks.chunks, 'test-file-123');
  const batches = VectorDBUtils.createUpsertBatch(chunks.chunks, 5, 'test-file-123');
  console.log(`  Vector records: ${vectors.length}`);
  console.log(`  Batch count: ${batches.length} (5 per batch)`);

  // Test chunk scoring
  console.log('\n📊 Chunk scoring analysis:');
  const scoredChunks = chunks.chunks
    .filter(chunk => chunk.metadata.retrievalScore !== undefined)
    .sort((a, b) => (b.metadata.retrievalScore || 0) - (a.metadata.retrievalScore || 0))
    .slice(0, 3);
  
  scoredChunks.forEach((chunk, index) => {
    console.log(`  Top ${index + 1}: Score ${chunk.metadata.retrievalScore?.toFixed(3)}, "${chunk.text.substring(0, 50)}..."`);
  });

  // Test hierarchical structure
  console.log('\n🏗️ Hierarchical structure detection:');
  const hierarchicalChunks = chunks.chunks.filter(chunk => 
    chunk.metadata.hierarchyLevel !== undefined
  );
  
  if (hierarchicalChunks.length > 0) {
    console.log(`  Hierarchical chunks: ${hierarchicalChunks.length}`);
    hierarchicalChunks.forEach(chunk => {
      console.log(`    Level ${chunk.metadata.hierarchyLevel}: ${chunk.text.substring(0, 50)}...`);
    });
  }

  console.log('\n✅ Advanced chunking demonstration complete!');
}

// Performance benchmark
async function performanceBenchmark() {
  console.log('\n⚡ Performance Benchmark:');
  
  const testSizes = [1000, 5000, 10000, 50000];
  const chunker = createTextChunker('FAST');
  
  for (const size of testSizes) {
    const testText = 'This is a test sentence. '.repeat(size / 25);
    
    const startTime = Date.now();
    const result = await chunker.chunkText(testText, 'other');
    const endTime = Date.now();
    
    const throughput = size / (endTime - startTime) * 1000; // chars per second
    
    console.log(`  ${size} chars: ${result.totalChunks} chunks in ${endTime - startTime}ms (${Math.round(throughput)} chars/sec)`);
  }
}

// Error handling tests
async function errorHandlingTests() {
  console.log('\n🛡️ Error Handling Tests:');
  
  try {
    const chunker = createTextChunker('OPENAI');
    
    // Empty input
    const emptyResult = await chunker.chunkText('', 'other');
    console.log(`  Empty input: ${emptyResult.totalChunks} chunks ✓`);
    
    // Very long input (should handle gracefully)
    const longText = 'Test '.repeat(100000);
    const longResult = await chunker.chunkText(longText, 'other');
    console.log(`  Long input: ${longResult.totalChunks} chunks ✓`);
    
    // Invalid document type (should default to 'other')
    const invalidResult = await chunker.chunkText('Test', 'invalid-type');
    console.log(`  Invalid type: ${invalidResult.metadata.documentType} ✓`);
    
  } catch (error) {
    console.error('  Error:', error);
  }
}

// Run all demonstrations
export async function runAllTests() {
  try {
    await demonstrateAdvancedChunking();
    await performanceBenchmark();
    await errorHandlingTests();
  } catch (error) {
    console.error('Test execution failed:', error);
  }
}

// Individual test exports
export {
  demonstrateAdvancedChunking,
  performanceBenchmark,
  errorHandlingTests,
  ACADEMIC_PAPER,
  TECHNICAL_DOCUMENT
};

// Run tests if this file is executed directly
if (require.main === module) {
  runAllTests();
}
