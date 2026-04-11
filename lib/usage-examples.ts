/**
 * Usage Examples for Embedding and Extraction Clients
 * Demonstrates how to use the frontend integration with the backend
 */

import { embeddingClient } from './embedding-client';
import { extractionClient } from './extraction-client';
import { uploadFileWithExtraction } from './file-extraction-service';

// Example 1: Generate embedding for a single text
export const generateSingleEmbedding = async (text: string) => {
  try {
    const result = await embeddingClient.generateEmbedding({
      text,
      provider: 'huggingface', // or 'openai', 'google', 'azure'
    });

    if (result.success) {
      console.log('Embedding generated:', {
        dimensions: result.data?.dimensions,
        provider: result.data?.provider,
      });
      return result.data?.embedding;
    } else {
      console.error('Failed to generate embedding:', result.error);
    }
  } catch (error) {
    console.error('Error generating embedding:', error);
  }
};

// Example 2: Semantic search
export const performSemanticSearch = async (query: string) => {
  try {
    const result = await embeddingClient.semanticSearch(query, {
      provider: 'huggingface',
      threshold: 0.7,
    });

    if (result.success) {
      console.log(`Found ${result.data?.count} similar chunks:`);
      result.data?.results.forEach((item: any, index: number) => {
        console.log(`${index + 1}. Similarity: ${item.similarity.toFixed(3)}`);
        console.log(`   File: ${item.fileTitle}`);
        console.log(`   Text: ${item.chunkText.substring(0, 100)}...`);
      });
      return result.data?.results;
    } else {
      console.error('Search failed:', result.error);
    }
  } catch (error) {
    console.error('Error performing semantic search:', error);
  }
};

// Example 3: Upload file with extraction and embedding
export const uploadAndProcessFile = async (
  fileUri: string,
  fileName: string,
  unitId: string
) => {
  try {
    const result = await uploadFileWithExtraction(
      fileUri,
      {
        unitId,
        fileName,
        fileType: 'application/pdf',
        description: 'Study material',
        category: 'LECTURE_NOTES',
      },
      (progress: number) => {
        console.log(`Upload progress: ${progress}%`);
      }
    );

    if (result.fileId) {
      console.log('File uploaded successfully:', {
        fileId: result.fileId,
        publicUrl: result.publicUrl,
      });

      if (result.extractionResult?.success) {
        console.log('Text extraction completed:', {
          extractedTextLength: result.extractionResult.data?.extractedText?.length,
          totalChunks: result.extractionResult.data?.totalChunks,
        });
      }
    }

    return result;
  } catch (error) {
    console.error('Error uploading file:', error);
  }
};

// Example 4: Process existing file for extraction
export const processExistingFile = async (
  fileId: string,
  fileName: string,
  fileUrl: string,
  unitId: string
) => {
  try {
    const result = await extractionClient.extractTextWithProgress(
      {
        fileId,
        fileName,
        fileUrl,
        unitId,
        mimeType: 'application/pdf',
      },
      (progress: number, status: string) => {
        console.log(`Extraction progress: ${progress}% - ${status}`);
      }
    );

    if (result.success) {
      console.log('Extraction completed:', {
        fileId: result.data?.fileId,
        textLength: result.data?.extractedText?.length,
      });
      return result.data;
    } else {
      console.error('Extraction failed:', result.error);
    }
  } catch (error) {
    console.error('Error processing file:', error);
  }
};

// Example 5: Calculate similarity between two texts
export const compareTexts = async (text1: string, text2: string) => {
  try {
    // Generate embeddings for both texts
    const [embedding1, embedding2] = await Promise.all([
      embeddingClient.generateEmbedding({ text: text1 }),
      embeddingClient.generateEmbedding({ text: text2 }),
    ]);

    if (embedding1.success && embedding2.success && embedding1.data && embedding2.data) {
      // Calculate similarity
      const similarityResult = await embeddingClient.calculateSimilarity(
        embedding1.data.embedding,
        embedding2.data.embedding
      );

      if (similarityResult.success && similarityResult.data) {
        console.log('Text similarity:', {
          similarity: similarityResult.data.similarity.toFixed(3),
          text1Length: similarityResult.data.embedding1Length,
          text2Length: similarityResult.data.embedding2Length,
        });
        return similarityResult.data.similarity;
      }
    }
  } catch (error) {
    console.error('Error comparing texts:', error);
  }
};

// Example 6: Health check
export const checkServicesHealth = async () => {
  try {
    const [embeddingHealth, extractionHealth] = await Promise.all([
      embeddingClient.healthCheck(),
      extractionClient.healthCheck(),
    ]);

    console.log('Service Health Status:');
    console.log('Embedding Service:', embeddingHealth.success ? '✅ Healthy' : '❌ Unhealthy');
    console.log('Extraction Service:', extractionHealth.success ? '✅ Healthy' : '❌ Unhealthy');

    return {
      embedding: embeddingHealth.success,
      extraction: extractionHealth.success,
    };
  } catch (error) {
    console.error('Error checking services health:', error);
  }
};

// Example usage in a React component:
/*
import React, { useState } from 'react';
import { generateSingleEmbedding, performSemanticSearch } from '../lib/usage-examples';

export default function SearchComponent() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);

  const handleSearch = async () => {
    if (!query.trim()) return;
    
    setLoading(true);
    const searchResults = await performSemanticSearch(query);
    setResults(searchResults || []);
    setLoading(false);
  };

  return (
    <View>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="Enter search query..."
        style={{ borderWidth: 1, padding: 10, marginBottom: 10 }}
      />
      <Button title="Search" onPress={handleSearch} disabled={loading} />
      
      {loading && <Text>Searching...</Text>}
      
      {results.map((result, index) => (
        <View key={index} style={{ padding: 10, borderBottomWidth: 1 }}>
          <Text>Similarity: {(result.similarity * 100).toFixed(1)}%</Text>
          <Text>File: {result.fileTitle}</Text>
          <Text>{result.chunkText}</Text>
        </View>
      ))}
    </View>
  );
}
*/
