/**
 * File Extraction Service Integration
 * Connects the React Native app with the NestJS file extraction backend
 */

import { FILE_EXTRACTION_URL } from './api-config';
const FILE_EXTRACTION_SERVICE_URL = FILE_EXTRACTION_URL;

export interface FileProcessingRequest {
  fileId: string;
  fileName: string;
  fileUrl: string;
  unitId: string;
  mimeType: string;
}

export interface FileProcessingResponse {
  success: boolean;
  message: string;
  data?: {
    fileId: string;
    extractedText: string;
    totalChunks: number;
  };
  error?: string;
}

export interface EmbeddingRequest {
  text: string;
  provider?: 'openai' | 'google';
}

export interface EmbeddingResponse {
  success: boolean;
  data?: {
    embedding: number[];
    dimensions: number;
    provider: string;
  };
  error?: string;
}

class FileExtractionServiceClient {
  private baseUrl: string;

  constructor(baseUrl: string = FILE_EXTRACTION_SERVICE_URL) {
    this.baseUrl = baseUrl;
  }

  /**
   * Process a file for text extraction and embedding
   */
  async processFile(request: FileProcessingRequest): Promise<FileProcessingResponse> {
    try {
      const response = await fetch(`${this.baseUrl}/file-extraction/process`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      });

      const result = await response.json();
      
      if (!response.ok) {
        throw new Error(result.message || 'Failed to process file');
      }

      return result;
    } catch (error) {
      console.error('[FileExtractionService] Process file error:', error);
      return {
        success: false,
        message: 'Failed to process file',
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Reprocess an existing file
   */
  async reprocessFile(fileId: string): Promise<FileProcessingResponse> {
    try {
      const response = await fetch(`${this.baseUrl}/file-extraction/reprocess/${fileId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      const result = await response.json();
      
      if (!response.ok) {
        throw new Error(result.message || 'Failed to reprocess file');
      }

      return result;
    } catch (error) {
      console.error('[FileExtractionService] Reprocess file error:', error);
      return {
        success: false,
        message: 'Failed to reprocess file',
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Generate embedding for text
   */
  async generateEmbedding(request: EmbeddingRequest): Promise<EmbeddingResponse> {
    try {
      const response = await fetch(`${this.baseUrl}/embeddings/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      });

      const result = await response.json();
      
      if (!response.ok) {
        throw new Error(result.message || 'Failed to generate embedding');
      }

      return result;
    } catch (error) {
      console.error('[FileExtractionService] Generate embedding error:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Generate embeddings for multiple texts
   */
  async generateBatchEmbeddings(texts: string[], provider: 'openai' | 'google' = 'openai'): Promise<EmbeddingResponse> {
    try {
      const response = await fetch(`${this.baseUrl}/embeddings/generate-batch`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ texts, provider }),
      });

      const result = await response.json();
      
      if (!response.ok) {
        throw new Error(result.message || 'Failed to generate batch embeddings');
      }

      return result;
    } catch (error) {
      console.error('[FileExtractionService] Generate batch embeddings error:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Check service health
   */
  async healthCheck(): Promise<{ success: boolean; message: string; timestamp?: string }> {
    try {
      const response = await fetch(`${this.baseUrl}/file-extraction/health`);
      const result = await response.json();
      
      return result;
    } catch (error) {
      console.error('[FileExtractionService] Health check error:', error);
      return {
        success: false,
        message: 'Service unavailable',
      };
    }
  }

  /**
   * Calculate similarity between two embeddings
   */
  async calculateSimilarity(embedding1: number[], embedding2: number[]): Promise<{
    success: boolean;
    data?: { similarity: number };
    error?: string;
  }> {
    try {
      const response = await fetch(
        `${this.baseUrl}/embeddings/similarity?embedding1=${embedding1.join(',')}&embedding2=${embedding2.join(',')}`,
        {
          method: 'GET',
          headers: {
            'Content-Type': 'application/json',
          },
        }
      );

      const result = await response.json();
      
      if (!response.ok) {
        throw new Error(result.message || 'Failed to calculate similarity');
      }

      return result;
    } catch (error) {
      console.error('[FileExtractionService] Calculate similarity error:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }
}

// Export singleton instance
export const fileExtractionService = new FileExtractionServiceClient();

/**
 * Enhanced upload function that integrates with the file extraction service
 */
export const uploadFileWithExtraction = async (
  fileUri: string,
  options: {
    unitId: string;
    fileName: string;
    fileType?: string;
    fileSize?: number;
    description?: string;
    category?: string;
  },
  onProgress?: (progress: number) => void,
) => {
  try {
    onProgress?.(10);

    // First, upload the file (using your existing upload logic)
    const uploadResult = await uploadFileToSupabase(fileUri, options, (progress) => {
      // Map upload progress to 10-60%
      onProgress?.(10 + (progress * 0.5));
    });

    if (uploadResult.error) {
      throw new Error(uploadResult.error);
    }

    onProgress?.(60);

    // Then, trigger file extraction and embedding
    const extractionResult = await fileExtractionService.processFile({
      fileId: uploadResult.fileId,
      fileName: options.fileName,
      fileUrl: uploadResult.publicUrl,
      unitId: options.unitId,
      mimeType: options.fileType || 'application/pdf',
    });

    onProgress?.(90);

    if (!extractionResult.success) {
      console.warn('[UploadWithExtraction] Extraction failed, but file uploaded:', extractionResult.error);
    }

    onProgress?.(100);

    return {
      ...uploadResult,
      extractionResult,
    };
  } catch (error) {
    console.error('[UploadWithExtraction] Error:', error);
    throw error;
  }
};

import { createClient } from '@supabase/supabase-js';
import { sendDocumentUploadNotification } from './notification-service';
import { storage } from './storage';

// Actual upload implementation
async function uploadFileToSupabase(
  fileUri: string, 
  options: {
    unitId: string;
    fileName: string;
    fileType?: string;
    fileSize?: number;
    description?: string;
    category?: string;
  }, 
  onProgress?: (progress: number) => void
) {
  try {
    onProgress?.(10);
    
    // Create upload URL
    const tokenResponse = await fetch(
      "https://xhwpzcqgjfhimxhozzxj.supabase.co/functions/v1/create-upload-url",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inhod3B6Y3FnamZoaW14aG96enhqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzExNDQwNzAsImV4cCI6MjA4NjcyMDA3MH0.U6S4n5XDPjh8n3dkWCBTTV6IwH_ttyZlEyQLLJ5sMSg`,
          ...(process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY && {
            apikey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
          }),
        },
        body: JSON.stringify({
          fileName: options.fileName,
          unitId: options.unitId,
          fileSize: options.fileSize,
          contentType: options.fileType || "application/octet-stream",
        }),
      },
    );
    
    if (!tokenResponse.ok) {
      throw new Error(`Failed to get upload URL: ${tokenResponse.status}`);
    }
    
    const { uploadUrl, path, publicUrl } = await tokenResponse.json();
    onProgress?.(30);

    // Upload file
    const fileResponse = await fetch(fileUri);
    const blob = await fileResponse.blob();
    const uploadResponse = await fetch(uploadUrl, {
      method: "PUT",
      body: blob,
      headers: {
        "Content-Type": options.fileType || "application/octet-stream",
      },
    });
    
    if (!uploadResponse.ok) {
      throw new Error(`Upload failed: ${uploadResponse.status}`);
    }
    
    onProgress?.(60);

    // Create database record
    const fileId = `file_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const insertData = {
      id: fileId,
      unit_id: options.unitId,
      course_id: null,
      uploader_id: 'current_user_id', // This should come from auth context
      title: options.fileName,
      description: options.description || '',
      file_url: publicUrl,
      file_type: options.fileType?.toUpperCase() || "PDF",
      file_size: options.fileSize,
      category: options.category || 'OTHER',
      tags: [],
      public_id: path,
      processing_status: "pending",
      is_starred: false,
    };

    if (!process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY) {
      throw new Error("EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY environment variable is required");
    }
    
    const serviceRoleClient = createClient(
      process.env.EXPO_PUBLIC_SUPABASE_URL!,
      process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY,
    );
    
    const { error } = await serviceRoleClient
      .from("files")
      .insert(insertData);
      
    if (error) throw error;
    
    onProgress?.(80);

    return {
      fileId,
      publicUrl,
      path,
      error: undefined,
    };
  } catch (error) {
    console.error('[UploadToSupabase] Error:', error);
    return {
      fileId: '',
      publicUrl: '',
      path: '',
      error: error instanceof Error ? error.message : 'Upload failed',
    };
  }
}