export interface FileProcessingResult {
  success: boolean;
  fileId: string;
  extractedText: string;
  totalChunks: number;
}

export interface EmbeddingJob {
  id: string;
  file_id: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  total_chunks: number;
  processed_chunks: number;
  error_message?: string;
  created_at: string;
  updated_at: string;
}

export interface FileEmbedding {
  id: string;
  file_id: string;
  unit_id: string; // UUID string
  chunk_text: string;
  chunk_index: number;
  embedding: number[];
  metadata?: any;
  created_at: string;
}

export interface ProcessingStatus {
  fileId: string;
  status: 'pending' | 'processing' | 'text_extracted' | 'completed' | 'failed';
  progress?: number;
  error?: string;
}