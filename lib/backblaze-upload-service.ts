/**
 * Production-Ready Backblaze B2 Upload Service
 * Integrates with the existing NestJS backend for secure file uploads
 */

import { supabase } from './supabase-client';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL;

export type FileCategory = 
  | 'NOTES' 
  | 'CATS' 
  | 'ASSIGNMENTS' 
  | 'PAST_PAPERS' 
  | 'REFERENCES' 
  | 'EXAM' 
  | 'OTHER';

export interface UploadOptions {
  unitId: string;
  fileName: string;
  contentType: string;
  description?: string;
  category?: FileCategory;
  tags?: string[];
}

export interface UploadResult {
  success: boolean;
  fileId: string;
  fileUrl: string;
  publicUrl: string;
  key: string;
  etag?: string;
  error?: string;
}

export interface FileInfo {
  id: string;
  title: string;
  description?: string;
  fileUrl: string;
  fileType: string;
  fileSize?: number;
  category?: FileCategory;
  tags?: string[];
  processingStatus?: string;
  created_at: string;
  updated_at: string;
  uploader: {
    id: string;
    fullName: string;
  };
  unit: {
    id: string;
    name?: string;
  };
}

class BackblazeUploadService {
  private async getAuthHeaders(): Promise<Record<string, string>> {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      
      if (!token) {
        throw new Error('No authentication token available');
      }

      return {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
      };
    } catch (error) {
      console.error('[BackblazeUpload] Error getting auth headers:', error);
      throw new Error('Authentication failed');
    }
  }

  private async getMultipartAuthHeaders(): Promise<Record<string, string>> {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token;
      
      if (!token) {
        throw new Error('No authentication token available');
      }

      return {
        'Authorization': `Bearer ${token}`,
        // Don't set Content-Type for multipart/form-data - let the browser set it with boundary
      };
    } catch (error) {
      console.error('[BackblazeUpload] Error getting multipart auth headers:', error);
      throw new Error('Authentication failed');
    }
  }

  /**
   * Upload file directly to Backblaze B2 via backend
   */
  async uploadFile(
    file: File | { uri: string; type: string; name: string },
    options: UploadOptions,
    onProgress?: (progress: number, stage: string) => void
  ): Promise<UploadResult> {
    try {
      onProgress?.(5, 'Preparing upload...');

      if (!BACKEND_URL) {
        throw new Error('Backend URL not configured');
      }

      // Validate required parameters
      if (!options.unitId || !options.fileName) {
        throw new Error('Missing required parameters: unitId and fileName are required');
      }

      onProgress?.(10, 'Creating upload request...');

      // Create FormData for multipart upload
      const formData = new FormData();
      
      // Handle React Native vs Web File objects
      if ('uri' in file) {
        // React Native file object
        formData.append('file', {
          uri: file.uri,
          type: file.type || options.contentType,
          name: file.name || options.fileName,
        } as any);
      } else {
        // Web File object
        formData.append('file', file);
      }

      // Add metadata
      formData.append('unitId', options.unitId);
      formData.append('fileName', options.fileName);
      formData.append('contentType', options.contentType);
      
      if (options.description) {
        formData.append('description', options.description);
      }
      
      if (options.category) {
        formData.append('category', options.category);
      }
      
      if (options.tags && options.tags.length > 0) {
        formData.append('tags', JSON.stringify(options.tags));
      }

      onProgress?.(20, 'Uploading to Backblaze B2...');

      // Get auth headers for multipart request
      const headers = await this.getMultipartAuthHeaders();

      // Upload to backend
      const response = await fetch(`${BACKEND_URL}/storage/upload`, {
        method: 'POST',
        headers,
        body: formData,
      });

      onProgress?.(80, 'Processing upload...');

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ message: 'Upload failed' }));
        throw new Error(errorData.message || `Upload failed with status ${response.status}`);
      }

      const result = await response.json();

      onProgress?.(100, 'Upload complete!');

      return {
        success: true,
        fileId: result.fileId,
        fileUrl: result.fileUrl || result.publicUrl,
        publicUrl: result.publicUrl,
        key: result.key,
        etag: result.etag,
      };

    } catch (error) {
      console.error('[BackblazeUpload] Upload failed:', error);
      return {
        success: false,
        fileId: '',
        fileUrl: '',
        publicUrl: '',
        key: '',
        error: error instanceof Error ? error.message : 'Upload failed',
      };
    }
  }

  /**
   * Get secure download URL for a file
   */
  async getDownloadUrl(fileId: string): Promise<{
    success: boolean;
    downloadUrl?: string;
    fileName?: string;
    fileSize?: number;
    error?: string;
  }> {
    try {
      if (!BACKEND_URL) {
        throw new Error('Backend URL not configured');
      }

      const headers = await this.getAuthHeaders();

      const response = await fetch(`${BACKEND_URL}/storage/download-url/${fileId}`, {
        method: 'GET',
        headers,
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ message: 'Failed to get download URL' }));
        throw new Error(errorData.message || `Request failed with status ${response.status}`);
      }

      const result = await response.json();

      return {
        success: true,
        downloadUrl: result.downloadUrl,
        fileName: result.fileName,
        fileSize: result.fileSize,
      };

    } catch (error) {
      console.error('[BackblazeUpload] Get download URL failed:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get download URL',
      };
    }
  }

  /**
   * Get file information and metadata
   */
  async getFileInfo(fileId: string): Promise<{
    success: boolean;
    file?: FileInfo;
    error?: string;
  }> {
    try {
      if (!BACKEND_URL) {
        throw new Error('Backend URL not configured');
      }

      const headers = await this.getAuthHeaders();

      const response = await fetch(`${BACKEND_URL}/storage/file/${fileId}`, {
        method: 'GET',
        headers,
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ message: 'File not found' }));
        throw new Error(errorData.message || `Request failed with status ${response.status}`);
      }

      const result = await response.json();

      return {
        success: true,
        file: result.file,
      };

    } catch (error) {
      console.error('[BackblazeUpload] Get file info failed:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get file info',
      };
    }
  }

  /**
   * Update file metadata
   */
  async updateFileMetadata(
    fileId: string,
    updates: {
      title?: string;
      description?: string;
      category?: FileCategory;
      tags?: string[];
    }
  ): Promise<{ success: boolean; error?: string }> {
    try {
      if (!BACKEND_URL) {
        throw new Error('Backend URL not configured');
      }

      const headers = await this.getAuthHeaders();

      const response = await fetch(`${BACKEND_URL}/storage/file/${fileId}/update`, {
        method: 'POST',
        headers,
        body: JSON.stringify(updates),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ message: 'Update failed' }));
        throw new Error(errorData.message || `Update failed with status ${response.status}`);
      }

      return { success: true };

    } catch (error) {
      console.error('[BackblazeUpload] Update metadata failed:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to update file',
      };
    }
  }

  /**
   * Delete file from Backblaze B2 and database
   */
  async deleteFile(fileId: string): Promise<{ success: boolean; error?: string }> {
    try {
      if (!BACKEND_URL) {
        throw new Error('Backend URL not configured');
      }

      const headers = await this.getAuthHeaders();

      const response = await fetch(`${BACKEND_URL}/storage/file/${fileId}`, {
        method: 'DELETE',
        headers,
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ message: 'Delete failed' }));
        throw new Error(errorData.message || `Delete failed with status ${response.status}`);
      }

      return { success: true };

    } catch (error) {
      console.error('[BackblazeUpload] Delete file failed:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to delete file',
      };
    }
  }

  /**
   * Get files for a unit with pagination and filtering
   */
  async getUnitFiles(
    unitId: string,
    options: {
      page?: number;
      limit?: number;
      category?: string;
      search?: string;
      sortBy?: string;
      sortOrder?: 'asc' | 'desc';
    } = {}
  ): Promise<{
    success: boolean;
    files?: FileInfo[];
    total?: number;
    page?: number;
    totalPages?: number;
    error?: string;
  }> {
    try {
      if (!BACKEND_URL) {
        throw new Error('Backend URL not configured');
      }

      const params = new URLSearchParams({
        page: (options.page || 1).toString(),
        limit: Math.min(options.limit || 20, 50).toString(),
      });

      if (options.category && options.category !== 'ALL') {
        params.append('category', options.category);
      }

      if (options.search) {
        params.append('search', options.search);
      }

      if (options.sortBy) {
        params.append('sortBy', options.sortBy);
      }

      if (options.sortOrder) {
        params.append('sortOrder', options.sortOrder);
      }

      const headers = await this.getAuthHeaders();

      const response = await fetch(`${BACKEND_URL}/storage/unit/${unitId}/files?${params}`, {
        method: 'GET',
        headers,
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ message: 'Failed to get files' }));
        throw new Error(errorData.message || `Request failed with status ${response.status}`);
      }

      const result = await response.json();

      return {
        success: true,
        files: result.files,
        total: result.total,
        page: result.page,
        totalPages: result.totalPages,
      };

    } catch (error) {
      console.error('[BackblazeUpload] Get unit files failed:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to get unit files',
      };
    }
  }

  /**
   * Check if the storage service is healthy
   */
  async checkHealth(): Promise<{
    success: boolean;
    accessible?: boolean;
    bucket?: {
      name: string;
      publicUrl: string;
      endpoint: string;
    };
    error?: string;
  }> {
    try {
      if (!BACKEND_URL) {
        throw new Error('Backend URL not configured');
      }

      const headers = await this.getAuthHeaders();

      const response = await fetch(`${BACKEND_URL}/storage/health`, {
        method: 'GET',
        headers,
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ message: 'Health check failed' }));
        throw new Error(errorData.message || `Health check failed with status ${response.status}`);
      }

      const result = await response.json();

      return {
        success: true,
        accessible: result.accessible,
        bucket: result.bucket,
      };

    } catch (error) {
      console.error('[BackblazeUpload] Health check failed:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Health check failed',
      };
    }
  }

  /**
   * Helper method to format file size
   */
  formatFileSize(bytes: number): string {
    if (bytes === 0) return '0 Bytes';
    
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  /**
   * Helper method to determine file type from MIME type
   */
  getFileTypeFromMimeType(mimeType: string): string {
    if (mimeType.startsWith('image/')) return 'IMAGE';
    if (mimeType.startsWith('video/')) return 'VIDEO';
    if (mimeType.startsWith('audio/')) return 'AUDIO';
    if (mimeType.includes('pdf')) return 'PDF';
    if (mimeType.includes('document') || mimeType.includes('word')) return 'DOCUMENT';
    if (mimeType.includes('spreadsheet') || mimeType.includes('excel')) return 'SPREADSHEET';
    if (mimeType.includes('presentation') || mimeType.includes('powerpoint')) return 'PRESENTATION';
    if (mimeType.includes('text')) return 'TEXT';
    return 'OTHER';
  }
}

// Export singleton instance
export const backblazeUploadService = new BackblazeUploadService();