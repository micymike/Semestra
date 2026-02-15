// Embedding Generation Service for RAG System
// Handles batch processing, retries, and vector storage

import { PrismaClient } from '@prisma/client';
import { azureOpenAI } from './azure-openai';
import { ChunkingResult, TextChunk } from './text-chunking';

const prisma = new PrismaClient();

interface EmbeddingJob {
  id: string;
  fileId: string;
  unitId: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  totalChunks: number;
  processedChunks: number;
  error?: string;
  createdAt: Date;
  updatedAt: Date;
}

interface EmbeddingConfig {
  batchSize: number;
  maxRetries: number;
  retryDelay: number;
  timeoutMs: number;
}

class EmbeddingService {
  private config: EmbeddingConfig = {
    batchSize: 10, // Process 10 chunks at a time
    maxRetries: 3,
    retryDelay: 1000, // 1 second
    timeoutMs: 30000, // 30 seconds
  };

  // Process entire document and generate embeddings
  async processDocument(
    fileId: string,
    text: string,
    unitId: string,
    documentType?: string
  ): Promise<EmbeddingJob> {
    try {
      // Create embedding job record
      const job = await this.createEmbeddingJob(fileId, unitId);
      
      // Update job status to processing
      await this.updateJobStatus(job.id, 'processing');

      // Chunk the text
      const chunkingResult = await this.chunkText(text, documentType);
      
      // Update job with total chunks
      await this.updateJobProgress(job.id, 0, chunkingResult.totalChunks);

      // Process chunks in batches
      await this.processChunksInBatches(
        fileId,
        unitId,
        chunkingResult.chunks,
        job.id
      );

      // Mark job as completed
      await this.updateJobStatus(job.id, 'completed');
      
      return await this.getJob(job.id);
    } catch (error) {
      console.error('Document processing failed:', error);
      throw new Error(`Failed to process document: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  // Process chunks from webhook (existing file)
  async processFileFromWebhook(fileId: string, extractedText: string): Promise<void> {
    try {
      // Get file information
      const file = await prisma.file.findUnique({
        where: { id: fileId },
        include: { unit: true },
      });

      if (!file) {
        throw new Error('File not found');
      }

      // Check if embeddings already exist
      const existingEmbeddings = await prisma.documentEmbedding.count({
        where: { fileId },
      });

      if (existingEmbeddings > 0) {
        console.log(`Embeddings already exist for file ${fileId}`);
        return;
      }

      // Process the document
      await this.processDocument(fileId, extractedText, file.unitId, file.fileType);
      
      console.log(`Successfully processed embeddings for file ${fileId}`);
    } catch (error) {
      console.error(`Failed to process file ${fileId}:`, error);
      throw error;
    }
  }

  // Process individual chunks with retries
  private async processChunksInBatches(
    fileId: string,
    unitId: string,
    chunks: TextChunk[],
    jobId: string
  ): Promise<void> {
    const batches = this.createBatches(chunks, this.config.batchSize);
    let processedCount = 0;

    for (const batch of batches) {
      try {
        await this.processBatch(fileId, unitId, batch);
        processedCount += batch.length;
        
        // Update progress
        await this.updateJobProgress(jobId, processedCount, chunks.length);
        
        // Small delay between batches to avoid rate limiting
        if (batches.indexOf(batch) < batches.length - 1) {
          await this.delay(500);
        }
      } catch (error) {
        console.error(`Batch processing failed:`, error);
        throw error;
      }
    }
  }

  // Process a single batch of chunks
  private async processBatch(
    fileId: string,
    unitId: string,
    chunks: TextChunk[]
  ): Promise<void> {
    const embeddingPromises = chunks.map(chunk => 
      this.processChunkWithRetry(fileId, unitId, chunk)
    );

    await Promise.all(embeddingPromises);
  }

  // Process single chunk with retry logic
  private async processChunkWithRetry(
    fileId: string,
    unitId: string,
    chunk: TextChunk,
    attempt: number = 0
  ): Promise<void> {
    try {
      // Generate embedding
      const embeddingResponse = await this.generateEmbedding(chunk.text);
      const embedding = embeddingResponse.data[0].embedding;

      // Store in database
      await this.storeEmbedding(fileId, unitId, chunk, embedding);
      
    } catch (error) {
      if (attempt < this.config.maxRetries) {
        console.warn(`Chunk ${chunk.id} processing failed, retrying (${attempt + 1}/${this.config.maxRetries}):`, error);
        await this.delay(this.config.retryDelay * (attempt + 1));
        return this.processChunkWithRetry(fileId, unitId, chunk, attempt + 1);
      }
      
      console.error(`Failed to process chunk ${chunk.id} after ${this.config.maxRetries} attempts:`, error);
      throw error;
    }
  }

  // Generate embedding with timeout
  private async generateEmbedding(text: string): Promise<any> {
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Embedding generation timeout'));
      }, this.config.timeoutMs);

      azureOpenAI.createEmbedding(text)
        .then(result => {
          clearTimeout(timeout);
          resolve(result);
        })
        .catch(error => {
          clearTimeout(timeout);
          reject(error);
        });
    });
  }

  // Store embedding in database
  private async storeEmbedding(
    fileId: string,
    unitId: string,
    chunk: TextChunk,
    embedding: number[]
  ): Promise<void> {
    try {
      await prisma.documentEmbedding.create({
        data: {
          id: `embed_${fileId}_${chunk.index}`,
          fileId,
          unitId,
          chunkText: chunk.text,
          chunkIndex: chunk.index,
          embedding,
        },
      });
    } catch (error) {
      console.error(`Failed to store embedding for chunk ${chunk.id}:`, error);
      throw error;
    }
  }

  // Chunk text using the text chunker
  private async chunkText(text: string, documentType?: string): Promise<ChunkingResult> {
    const { textChunker } = await import('./text-chunking');
    return textChunker.chunkText(text, documentType);
  }

  // Create batches from chunks
  private createBatches<T>(items: T[], batchSize: number): T[][] {
    const batches: T[][] = [];
    for (let i = 0; i < items.length; i += batchSize) {
      batches.push(items.slice(i, i + batchSize));
    }
    return batches;
  }

  // Job management methods
  private async createEmbeddingJob(fileId: string, unitId: string): Promise<EmbeddingJob> {
    const job = await prisma.embeddingJob.create({
      data: {
        id: `job_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        fileId,
        unitId,
        status: 'pending',
        totalChunks: 0,
        processedChunks: 0,
      },
    });

    return {
      ...job,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
    };
  }

  private async updateJobStatus(jobId: string, status: EmbeddingJob['status']): Promise<void> {
    await prisma.embeddingJob.update({
      where: { id: jobId },
      data: { 
        status,
        updatedAt: new Date(),
      },
    });
  }

  private async updateJobProgress(jobId: string, processed: number, total: number): Promise<void> {
    await prisma.embeddingJob.update({
      where: { id: jobId },
      data: {
        processedChunks: processed,
        totalChunks: total,
        updatedAt: new Date(),
      },
    });
  }

  private async getJob(jobId: string): Promise<EmbeddingJob> {
    const job = await prisma.embeddingJob.findUnique({
      where: { id: jobId },
    });

    if (!job) {
      throw new Error('Job not found');
    }

    return {
      ...job,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
    };
  }

  // Utility methods
  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // Search embeddings for semantic search
  async searchEmbeddings(
    query: string,
    unitId: string,
    limit: number = 10,
    threshold: number = 0.7
  ): Promise<Array<{
    chunkText: string;
    similarity: number;
    fileId: string;
    chunkIndex: number;
    fileTitle: string;
  }>> {
    try {
      // Generate query embedding
      const queryEmbedding = await azureOpenAI.createEmbedding(query);
      const queryVector = queryEmbedding.data[0].embedding;

      // Perform similarity search using pgvector
      const results = await prisma.$queryRaw`
        SELECT 
          de.chunk_text,
          de.file_id,
          de.chunk_index,
          f.title as file_title,
          1 - (de.embedding <=> ${queryVector}::vector) as similarity
        FROM document_embeddings de
        JOIN files f ON de.file_id = f.id
        WHERE de.unit_id = ${unitId}
        AND 1 - (de.embedding <=> ${queryVector}::vector) > ${threshold}
        ORDER BY similarity DESC
        LIMIT ${limit}
      ` as Array<{
        chunk_text: string;
        file_id: string;
        chunk_index: number;
        file_title: string;
        similarity: number;
      }>;

      return results.map(result => ({
        chunkText: result.chunk_text,
        similarity: result.similarity,
        fileId: result.file_id,
        chunkIndex: result.chunk_index,
        fileTitle: result.file_title,
      }));
    } catch (error) {
      console.error('Embedding search failed:', error);
      throw new Error('Failed to search embeddings');
    }
  }

  // Get job status
  async getJobStatus(jobId: string): Promise<EmbeddingJob | null> {
    try {
      const job = await prisma.embeddingJob.findUnique({
        where: { id: jobId },
      });

      if (!job) {
        return null;
      }

      return {
        ...job,
        createdAt: job.createdAt,
        updatedAt: job.updatedAt,
      };
    } catch (error) {
      console.error('Failed to get job status:', error);
      return null;
    }
  }

  // List jobs for a file
  async getJobsForFile(fileId: string): Promise<EmbeddingJob[]> {
    try {
      const jobs = await prisma.embeddingJob.findMany({
        where: { fileId },
        orderBy: { createdAt: 'desc' },
      });

      return jobs.map((job: any) => ({
        ...job,
        createdAt: job.createdAt,
        updatedAt: job.updatedAt,
      }));
    } catch (error) {
      console.error('Failed to get jobs for file:', error);
      return [];
    }
  }

  // Delete embeddings for a file
  async deleteFileEmbeddings(fileId: string): Promise<void> {
    try {
      await prisma.documentEmbedding.deleteMany({
        where: { fileId },
      });
      
      console.log(`Deleted embeddings for file ${fileId}`);
    } catch (error) {
      console.error('Failed to delete embeddings:', error);
      throw new Error('Failed to delete embeddings');
    }
  }

  // Get embedding statistics for a unit
  async getUnitEmbeddingStats(unitId: string): Promise<{
    totalFiles: number;
    totalChunks: number;
    averageChunkSize: number;
    lastProcessed: Date | null;
  }> {
    try {
      const stats = await prisma.$queryRaw`
        SELECT 
          COUNT(DISTINCT de.file_id) as total_files,
          COUNT(*) as total_chunks,
          AVG(LENGTH(de.chunk_text)) as average_chunk_size,
          MAX(de.created_at) as last_processed
        FROM document_embeddings de
        WHERE de.unit_id = ${unitId}
      ` as Array<{
        total_files: bigint;
        total_chunks: bigint;
        average_chunk_size: number;
        last_processed: Date;
      }>;

      const result = stats[0];
      
      return {
        totalFiles: Number(result.total_files),
        totalChunks: Number(result.total_chunks),
        averageChunkSize: Math.round(result.average_chunk_size),
        lastProcessed: result.last_processed,
      };
    } catch (error) {
      console.error('Failed to get embedding stats:', error);
      return {
        totalFiles: 0,
        totalChunks: 0,
        averageChunkSize: 0,
        lastProcessed: null,
      };
    }
  }
}

// Export singleton instance
export const embeddingService = new EmbeddingService();

// Export types
export type { EmbeddingConfig, EmbeddingJob };

