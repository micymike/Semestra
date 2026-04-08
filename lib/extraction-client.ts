/**
 * Text Extraction Client for Frontend Integration
 * Connects React Native app with NestJS text extraction backend
 */

import { fileExtractionService, FileProcessingRequest, FileProcessingResponse } from './file-extraction-service';

export interface ExtractionRequest {
  fileId: string;
  fileName: string;
  fileUrl: string;
  unitId: string;
  mimeType: string;
}

export interface ExtractionResponse {
  success: boolean;
  message: string;
  data?: {
    fileId: string;
    extractedText: string;
    totalChunks: number;
    processingTime?: number;
  };
  error?: string;
}

export interface ReprocessRequest {
  fileId: string;
}

export interface HealthResponse {
  success: boolean;
  message: string;
  timestamp?: string;
}

/**
 * Text Extraction Client Class
 * Provides methods to interact with text extraction endpoints
 */
export class ExtractionClient {
  private baseUrl: string;

  constructor(baseUrl?: string) {
    this.baseUrl = baseUrl || process.env.EXPO_PUBLIC_BACKEND_URL || 'http://192.168.1.5:3001';
  }

  /**
   * Process a file for text extraction
   */
  async processFile(request: ExtractionRequest): Promise<ExtractionResponse> {
    try {
      const result = await fileExtractionService.processFile(request as FileProcessingRequest);
      
      return {
        success: result.success,
        message: result.message,
        data: result.data ? {
          fileId: result.data.fileId,
          extractedText: result.data.extractedText,
          totalChunks: result.data.totalChunks,
        } : undefined,
        error: result.error,
      };
    } catch (error) {
      console.error('[ExtractionClient] Process file error:', error);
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
  async reprocessFile(request: ReprocessRequest): Promise<ExtractionResponse> {
    try {
      const result = await fileExtractionService.reprocessFile(request.fileId);
      
      return {
        success: result.success,
        message: result.message,
        data: result.data ? {
          fileId: result.data.fileId,
          extractedText: result.data.extractedText,
          totalChunks: result.data.totalChunks,
        } : undefined,
        error: result.error,
      };
    } catch (error) {
      console.error('[ExtractionClient] Reprocess file error:', error);
      return {
        success: false,
        message: 'Failed to reprocess file',
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Check extraction service health
   */
  async healthCheck(): Promise<HealthResponse> {
    try {
      const response = await fetch(`${this.baseUrl}/file-extraction/health`);
      const result = await response.json();
      
      return result;
    } catch (error) {
      console.error('[ExtractionClient] Health check error:', error);
      return {
        success: false,
        message: 'Service unavailable',
      };
    }
  }

  /**
   * Get extraction status for a file
   */
  async getExtractionStatus(fileId: string): Promise<{
    success: boolean;
    data?: {
      fileId: string;
      status: 'pending' | 'processing' | 'completed' | 'failed';
      progress: number;
      extractedText?: string;
      error?: string;
    };
    error?: string;
  }> {
    try {
      const response = await fetch(`${this.baseUrl}/file-extraction/status/${fileId}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
      });

      const result = await response.json();
      
      if (!response.ok) {
        throw new Error(result.message || 'Failed to get extraction status');
      }

      return result;
    } catch (error) {
      console.error('[ExtractionClient] Get status error:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Extract text from uploaded file with progress tracking
   */
  async extractTextWithProgress(
    request: ExtractionRequest,
    onProgress?: (progress: number, status: string) => void
  ): Promise<ExtractionResponse> {
    try {
      onProgress?.(0, 'Starting extraction...');

      // Start the extraction process
      const result = await this.processFile(request);
      
      if (!result.success) {
        onProgress?.(100, 'Extraction failed');
        return result;
      }

      onProgress?.(50, 'Processing file...');

      // Poll for status updates
      let attempts = 0;
      const maxAttempts = 60; // 5 minutes max
      
      while (attempts < maxAttempts) {
        const statusResult = await this.getExtractionStatus(request.fileId);
        
        if (statusResult.success && statusResult.data) {
          const { status, progress } = statusResult.data;
          
          onProgress?.(progress, `Processing... ${status}`);
          
          if (status === 'completed') {
            onProgress?.(100, 'Extraction completed');
            return {
              success: true,
              message: 'Text extraction completed successfully',
              data: {
                fileId: request.fileId,
                extractedText: statusResult.data.extractedText || '',
                totalChunks: 0, // This would come from the actual response
              },
            };
          } else if (status === 'failed') {
            onProgress?.(100, 'Extraction failed');
            return {
              success: false,
              message: 'Text extraction failed',
              error: statusResult.data.error,
            };
          }
        }
        
        // Wait 5 seconds before next poll
        await new Promise(resolve => setTimeout(resolve, 5000));
        attempts++;
      }

      onProgress?.(100, 'Extraction timeout');
      return {
        success: false,
        message: 'Extraction timed out',
        error: 'Process took too long to complete',
      };
    } catch (error) {
      console.error('[ExtractionClient] Extract with progress error:', error);
      onProgress?.(100, 'Extraction failed');
      return {
        success: false,
        message: 'Failed to extract text',
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }
}

// Export singleton instance
export const extractionClient = new ExtractionClient();

// Export convenience functions
export const processFile = (request: ExtractionRequest) =>
  extractionClient.processFile(request);

export const reprocessFile = (fileId: string) =>
  extractionClient.reprocessFile({ fileId });

export const getExtractionStatus = (fileId: string) =>
  extractionClient.getExtractionStatus(fileId);

export const extractTextWithProgress = (
  request: ExtractionRequest,
  onProgress?: (progress: number, status: string) => void
) =>
  extractionClient.extractTextWithProgress(request, onProgress);
