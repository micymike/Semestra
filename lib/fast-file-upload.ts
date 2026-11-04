// Fast File Upload Service for Semestra
// Uses signed URLs for direct uploads to Supabase Storage

import { supabase } from './supabase-client';
import { BACKEND_URL } from './api-config';

interface UploadOptions {
  unitId: string;
  fileName: string;
  fileType?: string;
  fileSize?: number;
}

interface UploadResult {
  path: string;
  publicUrl: string;
  error?: string;
}

interface UploadProgress {
  loaded: number;
  total: number;
  percentage: number;
}

class FastFileUploadService {
  private supabaseUrl: string;
  private functionUrl: string;

  constructor() {
    this.supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL!;
    // Signed URLs now come from our backend (POST /storage/supabase-upload-url)
    // instead of the retired create-upload-url edge function.
    this.functionUrl = `${BACKEND_URL}/storage/supabase-upload-url`;
  }

  /**
   * Get a signed upload URL from the backend
   */
  async getUploadUrl(options: UploadOptions): Promise<{
    uploadUrl: string;
    path: string;
    publicUrl: string;
    expiresIn: number;
  }> {
    try {
      console.log('[FastUpload] Getting upload URL for:', options);
      
      // Get current session
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      
      if (sessionError || !session) {
        console.error('[FastUpload] Auth error:', sessionError);
        throw new Error('User not authenticated');
      }

      console.log('[FastUpload] Making request to:', this.functionUrl);
      console.log('[FastUpload] Request body:', {
        fileName: options.fileName,
        unitId: options.unitId,
        fileSize: options.fileSize,
        contentType: options.fileType || 'application/octet-stream',
      });

      // Add timeout to prevent hanging
      const controller = new AbortController();
      const timeoutId = setTimeout(() => {
        console.log('[FastUpload] ⏰ Timeout reached, aborting request...');
        controller.abort();
      }, 10000); // 10 second timeout

      let response;
      try {
        console.log('[FastUpload] 🚀 Sending fetch request...');
        response = await fetch(this.functionUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({
            fileName: options.fileName,
            unitId: options.unitId,
            fileSize: options.fileSize,
            contentType: options.fileType || 'application/octet-stream',
          }),
          signal: controller.signal,
        });
        console.log('[FastUpload] ✅ Fetch completed, got response');
      } catch (fetchError: any) {
        console.error('[FastUpload] ❌ Fetch failed:', fetchError);
        if (fetchError.name === 'AbortError') {
          throw new Error('Request timeout - upload service not responding within 10 seconds');
        }
        throw fetchError;
      } finally {
        clearTimeout(timeoutId);
      }

      console.log('[FastUpload] Response status:', response.status);
      console.log('[FastUpload] Response headers:', response.headers);

      if (!response.ok) {
        const errorData = await response.json();
        console.error('[FastUpload] Error response:', errorData);
        throw new Error(errorData.error || 'Failed to get upload URL');
      }

      const result = await response.json();
      console.log('[FastUpload] Successfully got upload URL:', {
        uploadUrl: result.uploadUrl?.substring(0, 50) + '...',
        path: result.path,
        publicUrl: result.publicUrl,
        expiresIn: result.expiresIn
      });

      return result;
    } catch (error) {
      console.error('[FastUpload] Error getting upload URL:', error);
      throw error;
    }
  }

  /**
   * Upload file directly to Supabase Storage using signed URL
   */
  async uploadFile(
    fileUri: string,
    options: UploadOptions,
    onProgress?: (progress: UploadProgress) => void
  ): Promise<UploadResult> {
    try {
      // Step 1: Get signed upload URL
      const { uploadUrl, path, publicUrl } = await this.getUploadUrl(options);

      // Step 2: Get file info
      const fileInfo = await this.getFileInfo(fileUri);
      
      // Step 3: Upload directly to storage
      const response = await fetch(uploadUrl, {
        method: 'PUT',
        body: fileInfo.blob,
        headers: {
          'Content-Type': options.fileType || 'application/octet-stream',
        },
      });

      if (!response.ok) {
        throw new Error('Upload failed');
      }

      // Step 4: Create file record in database
      const fileRecordId = await this.createFileRecord({
        path,
        fileName: options.fileName,
        unitId: options.unitId,
        fileSize: fileInfo.size,
        fileType: options.fileType,
        publicUrl,
      });

      // Step 5: Trigger AI processing (Edge Function)
      // This extracts text and populates description for immediate context
      this.triggerAIProcessing(fileRecordId, options.fileName, options.unitId, publicUrl).catch(err => {
        console.error('[FastUpload] AI trigger failed:', err);
      });

      return {
        path,
        publicUrl,
      };
    } catch (error) {
      console.error('Upload error:', error);
      return {
        path: '',
        publicUrl: '',
        error: error instanceof Error ? error.message : 'Upload failed',
      };
    }
  }

  /**
   * Upload file with progress tracking using XMLHttpRequest
   */
  async uploadFileWithProgress(
    fileUri: string,
    options: UploadOptions,
    onProgress?: (progress: UploadProgress) => void
  ): Promise<UploadResult> {
    return new Promise(async (resolve) => {
      try {
        // Step 1: Get signed upload URL
        const { uploadUrl, path, publicUrl } = await this.getUploadUrl(options);

        // Step 2: Get file info
        const fileInfo = await this.getFileInfo(fileUri);

        // Step 3: Upload with progress tracking
        const xhr = new XMLHttpRequest();

        // Progress tracking
        if (onProgress) {
          xhr.upload.onprogress = (event) => {
            if (event.lengthComputable) {
              const progress: UploadProgress = {
                loaded: event.loaded,
                total: event.total,
                percentage: Math.round((event.loaded / event.total) * 100),
              };
              onProgress(progress);
            }
          };
        }

        // Handle completion
        xhr.onload = async () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            try {
              // Create file record in database
              const fileRecordId = await this.createFileRecord({
                path,
                fileName: options.fileName,
                unitId: options.unitId,
                fileSize: fileInfo.size,
                fileType: options.fileType,
                publicUrl,
              });

              // Trigger AI processing (Edge Function)
              this.triggerAIProcessing(fileRecordId, options.fileName, options.unitId, publicUrl).catch(err => {
                console.error('[FastUpload] AI trigger failed:', err);
              });

              resolve({
                path,
                publicUrl,
              });
            } catch (error) {
              resolve({
                path: '',
                publicUrl: '',
                error: error instanceof Error ? error.message : 'Failed to create file record',
              });
            }
          } else {
            resolve({
              path: '',
              publicUrl: '',
              error: `Upload failed with status ${xhr.status}`,
            });
          }
        };

        // Handle errors
        xhr.onerror = () => {
          resolve({
            path: '',
            publicUrl: '',
            error: 'Network error during upload',
          });
        };

        // Configure and send request
        xhr.open('PUT', uploadUrl);
        xhr.setRequestHeader('Content-Type', options.fileType || 'application/octet-stream');
        xhr.send(fileInfo.blob);

      } catch (error) {
        resolve({
          path: '',
          publicUrl: '',
          error: error instanceof Error ? error.message : 'Upload setup failed',
        });
      }
    });
  }

  /**
   * Get file information from URI
   */
  private async getFileInfo(fileUri: string): Promise<{
    blob: Blob;
    size: number;
    name: string;
  }> {
    const response = await fetch(fileUri);
    const blob = await response.blob();
    
    // Extract filename from URI
    const uriParts = fileUri.split('/');
    const fileName = uriParts[uriParts.length - 1] || 'unknown_file';

    return {
      blob,
      size: blob.size,
      name: fileName,
    };
  }

  /**
   * Create file record in database after successful upload
   */
  private async createFileRecord(data: {
    path: string;
    fileName: string;
    unitId: string;
    fileSize: number;
    fileType?: string;
    publicUrl: string;
  }): Promise<string> {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      
      if (!user) {
        throw new Error('User not authenticated');
      }

      // Determine file category based on file name or type
      const category = this.determineFileCategory(data.fileName, data.fileType);
      const fileId = `file_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

      const { error } = await supabase
        .from('files')
        .insert({
          id: fileId,
          unit_id: data.unitId,
          uploader_id: user.id,
          title: data.fileName,
          description: '',
          file_url: data.publicUrl,
          file_type: data.fileType?.toUpperCase() || 'OTHER',
          file_size: data.fileSize,
          tags: [],
          category,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });

      if (error) {
        console.error('Error creating file record:', error);
        throw error;
      }

      return fileId;
    } catch (error) {
      console.error('Error creating file record:', error);
      throw error;
    }
  }

  /**
   * Trigger AI processing (Edge Function)
   */
  private async triggerAIProcessing(fileId: string, fileName: string, unitId: string, fileUrl: string) {
    try {
      console.log('[FastUpload] Triggering AI processing for:', fileId);
      
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;

      const response = await fetch(`${this.supabaseUrl}/functions/v1/process-embeddings`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          fileId,
          unitId,
          fileName,
          fileUrl,
          text: '', // Edge function will extract from URL
        }),
      });

      if (!response.ok) {
        console.error('[FastUpload] AI Trigger failed status:', response.status);
      }
    } catch (error) {
      console.error('[FastUpload] AI Trigger error:', error);
    }
  }

  /**
   * Determine file category based on filename and type
   */
  private determineFileCategory(fileName: string, fileType?: string): string {
    const name = fileName.toLowerCase();
    const type = fileType?.toLowerCase() || '';

    if (name.includes('note') || name.includes('notes') || type.includes('text')) {
      return 'NOTES';
    }
    if (name.includes('assignment') || name.includes('hw') || name.includes('homework')) {
      return 'ASSIGNMENT';
    }
    if (name.includes('exam') || name.includes('test') || name.includes('quiz')) {
      return 'EXAM';
    }
    if (name.includes('slide') || name.includes('presentation') || name.includes('ppt') || type.includes('presentation')) {
      return 'SLIDES';
    }

    return 'OTHER';
  }

  /**
   * Get public URL for a file
   */
  getPublicUrl(path: string): string {
    const { data } = supabase.storage
      .from('files')
      .getPublicUrl(path);
    
    return data.publicUrl;
  }

  /**
   * Delete file from storage and database
   */
  async deleteFile(path: string, fileId: string): Promise<void> {
    try {
      // Delete from storage
      const { error: storageError } = await supabase.storage
        .from('files')
        .remove([path]);

      if (storageError) {
        console.error('Error deleting file from storage:', storageError);
      }

      // Delete from database
      const { error: dbError } = await supabase
        .from('files')
        .delete()
        .eq('id', fileId);

      if (dbError) {
        console.error('Error deleting file record:', dbError);
        throw dbError;
      }
    } catch (error) {
      console.error('Error deleting file:', error);
      throw error;
    }
  }
}

// Export singleton instance
export const fastFileUploadService = new FastFileUploadService();

// Export types for use in components
export type { UploadOptions, UploadProgress, UploadResult };

