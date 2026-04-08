/**
 * File Extraction Service Integration
 * Connects the React Native app with the NestJS file extraction backend
 * This service enhances existing uploads with AI processing without breaking current flows
 */

const FILE_EXTRACTION_SERVICE_URL = process.env.EXPO_PUBLIC_BACKEND_URL || process.env.EXPO_PUBLIC_FILE_EXTRACTION_URL || 'http://localhost:3001';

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

class FileExtractionServiceClient {
  private baseUrl: string;

  constructor(baseUrl: string = FILE_EXTRACTION_SERVICE_URL) {
    this.baseUrl = baseUrl;
  }

  /**
   * Process a file for text extraction and embedding
   */
  async processFile(request: FileProcessingRequest): Promise<FileProcessingResponse> {
    const url = `${this.baseUrl}/file-extraction/process`;
    console.log('[FileExtractionService] Calling:', url);
    console.log('[FileExtractionService] Request:', JSON.stringify(request));
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(request),
      });

      console.log('[FileExtractionService] Response status:', response.status);
      
      const result = await response.json();
      console.log('[FileExtractionService] Response body:', JSON.stringify(result));
      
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
   * Generate embedding for text
   */
  async generateEmbedding(text: string, provider: 'openai' | 'google' = 'openai') {
    try {
      const response = await fetch(`${this.baseUrl}/embeddings/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text, provider }),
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
}

// Export singleton instance
export const fileExtractionService = new FileExtractionServiceClient();

/**
 * AI Enhancement Hook for existing upload functions
 * Call this after your existing upload completes successfully
 */
export const enhanceUploadWithAI = async (
  fileData: {
    fileId: string;
    fileName: string;
    fileUrl: string;
    unitId: string;
    mimeType: string;
  },
  onProgress?: (progress: number, stage: string) => void,
) => {
  console.log('[EnhanceUpload] Called with:', JSON.stringify(fileData));
  console.log('[EnhanceUpload] Backend URL:', FILE_EXTRACTION_SERVICE_URL);
  
  try {
    onProgress?.(5, 'Checking AI service...');
    
    // Check if extraction service is available
    console.log('[EnhanceUpload] Running health check...');
    const healthCheck = await fileExtractionService.healthCheck();
    console.log('[EnhanceUpload] Health check result:', JSON.stringify(healthCheck));
    
    if (!healthCheck.success) {
      console.warn('[EnhanceUpload] File extraction service unavailable, skipping AI processing');
      return { success: true, aiProcessing: false, message: 'AI service unavailable' };
    }

    onProgress?.(10, 'Starting AI processing...');

    // Trigger file extraction and embedding (fire and forget for non-blocking)
    fileExtractionService.processFile(fileData)
      .then((result) => {
        if (result.success) {
          console.log('[EnhanceUpload] AI processing completed successfully');
          onProgress?.(100, 'AI processing completed');
        } else {
          console.warn('[EnhanceUpload] AI processing failed:', result.error);
          onProgress?.(100, 'AI processing failed');
        }
      })
      .catch((error) => {
        console.error('[EnhanceUpload] AI processing error:', error);
        onProgress?.(100, 'AI processing error');
      });

    onProgress?.(20, 'AI processing started in background');
    return { success: true, aiProcessing: true, message: 'AI processing started' };
  } catch (error) {
    console.error('[EnhanceUpload] Error:', error);
    // Don't fail the upload if AI processing fails
    return { 
      success: true, 
      aiProcessing: false, 
      error: error instanceof Error ? error.message : 'Unknown error',
      message: 'Upload successful, AI processing failed'
    };
  }
};