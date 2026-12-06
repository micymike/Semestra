// R2 File Upload Service for Semestra
// Handles secure file uploads to Cloudflare R2 through backend API

import { BACKEND_URL } from './api-config';
import { supabase, SupabaseHelper } from './supabase-client';
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';

// Common category types for both services
export type FileCategory = 
  | 'NOTES' 
  | 'CATS' 
  | 'ASSIGNMENTS' 
  | 'PAST_PAPERS' 
  | 'REFERENCES' 
  | 'EXAM' 
  | 'OTHER' 
  | 'ASSIGNMENT' 
  | 'SLIDES';

export interface R2UploadOptions {
  unitId: string;
  fileName: string;
  contentType: string;
  description?: string;
  category?: FileCategory;
  tags?: string[];
}

export interface R2UploadResult {
  fileId: string;
  fileUrl: string;
  publicUrl: string;
  key: string;
  etag?: string;
}

export interface R2FileInfo {
  id: string;
  unit_id: string;
  uploader_id: string;
  title: string;
  description?: string;
  file_url: string;
  file_type: string;
  file_size?: number;
  category?: FileCategory;
  tags?: string[];
  processing_status?: string;
  created_at: string;
  updated_at: string;
  users?: {
    full_name: string;
  };
  units?: {
    name: string;
  };
}

// Legacy FileSystem API (uploadAsync/downloadAsync live here, not on the
// v19 package root). MULTIPART = 1 is a stable native contract
// (BINARY_CONTENT = 0); passing undefined would send BINARY and the server
// would see no file at all.
const UPLOAD_TYPE_MULTIPART = 1;

class R2FileUploadService {
  // Helper method to get authentication headers
  private async getAuthHeaders(contentType?: string): Promise<Record<string, string>> {
    const user = await SupabaseHelper.getCurrentUser();
    const token = await this.getAuthToken();
    
    console.log('[R2FileUpload] Auth token available:', !!token);
    console.log('[R2FileUpload] Session user:', user?.id);
    
    const headers: Record<string, string> = {
      'Authorization': token ? `Bearer ${token}` : '',
    };
    
    // ONLY set content type when explicitly needed
    if (contentType) {
      headers['Content-Type'] = contentType;
    }
    
    return headers;
  }

  // Helper method to get auth token
  private async getAuthToken(): Promise<string | null> {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      return session?.access_token || null;
    } catch (error) {
      console.error('[R2FileUpload] Error getting auth token:', error);
      return null;
    }
  }

  // Force refresh the Supabase session (called on 401)
  private async refreshSession(): Promise<string | null> {
    try {
      const { data: { session }, error } = await supabase.auth.refreshSession();
      if (error) {
        console.warn('[R2FileUpload] Session refresh failed:', error.message);
        return null;
      }
      return session?.access_token || null;
    } catch (error) {
      console.error('[R2FileUpload] Error refreshing session:', error);
      return null;
    }
  }

  // Internal fetch with auto-retry on 401
  private async fetchWithAuth(
    url: string,
    options: RequestInit = {}
  ): Promise<Response> {
    const headers = await this.getAuthHeaders(options.headers?.['Content-Type'] as string | undefined);
    const mergedHeaders = { ...headers, ...options.headers };

    let response = await fetch(url, { ...options, headers: mergedHeaders });

    // If 401, try refreshing session and retry once
    if (response.status === 401) {
      console.warn('[R2FileUpload] Got 401, attempting session refresh...');
      const newToken = await this.refreshSession();
      if (newToken) {
        const retryHeaders: Record<string, string> = {
          ...(mergedHeaders as Record<string, string>),
          'Authorization': `Bearer ${newToken}`,
        };
        response = await fetch(url, { ...options, headers: retryHeaders });
      }
    }

    return response;
  }

  // Generate presigned upload URL for client-side uploads
  async generateUploadUrl(options: R2UploadOptions): Promise<{
    uploadUrl: string;
    publicUrl: string;
    fileId: string;
    key: string;
  }> {
    try {
      const response = await this.fetchWithAuth(`${BACKEND_URL}/storage/generate-upload-url`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(options),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to generate upload URL');
      }

      const result = await response.json();
      return {
        uploadUrl: result.uploadUrl,
        publicUrl: result.publicUrl,
        fileId: result.fileId,
        key: result.key,
      };
    } catch (error) {
      console.error('Failed to generate R2 upload URL:', error);
      throw new Error('Unable to generate upload URL');
    }
  }

  // Handle direct file upload (for mobile app or large files).
  // onProgress (0..1) reports REAL bytes on web (XHR upload events). On native,
  // fetch gives no upload progress, so the caller keeps its staged values.
  // Includes a stall watchdog on web: 90s with zero bytes moving aborts with a
  // clear error instead of hanging on a fake percentage forever.
  async uploadFile(
    file: File | Blob | string, // Accept file URI for React Native
    options: R2UploadOptions,
    onProgress?: (fraction: number) => void,
  ): Promise<R2UploadResult> {
    const isWebUpload = Platform.OS === 'web' && typeof file !== 'string' && !(file as any)?.uri;
    if (isWebUpload && typeof XMLHttpRequest !== 'undefined') {
      return this.uploadFileWithProgress(file as File | Blob, options, onProgress);
    }
    // Native file URIs bypass the JS bridge via expo-file-system: fetch +
    // FormData loads the whole file into JS memory, which freezes the app
    // (black screen → ANR) on files of tens of MB.
    const nativeUri = typeof file === 'string' ? file : (file as any)?.uri;
    if (Platform.OS !== 'web' && typeof nativeUri === 'string' && nativeUri) {
      return this.uploadFileNative(nativeUri, options);
    }
    try {
      // Create FormData manually to avoid React Native issues
      const formData = new FormData();
      
      // Handle React Native File URI vs web File
      if (typeof file === 'string') {
        // React Native File URI - proper format for React Native FormData
        const fileObj = {
          uri: file,
          type: options.contentType || 'application/octet-stream',
          name: options.fileName,
        };
        formData.append('file', fileObj as any);
      } else if ((file as any)?.uri) {
        // React Native File object with uri
        const fileObj = {
          uri: (file as any).uri,
          type: options.contentType || 'application/octet-stream',
          name: options.fileName,
        };
        formData.append('file', fileObj as any);
      } else {
        // Web File - append directly
        formData.append('file', file as File);
      }
      
      formData.append('unitId', options.unitId);
      formData.append('fileName', options.fileName);
      formData.append('contentType', options.contentType || 'application/octet-stream');
      
      if (options.description) {
        formData.append('description', options.description);
      }
      
      if (options.category) {
        formData.append('category', options.category);
      }
      
      if (options.tags && Array.isArray(options.tags) && options.tags.length > 0) {
        // Send tags as comma-separated string for backend to parse
        formData.append('tags', options.tags.join(','));
      }

      const response = await this.fetchWithAuth(`${BACKEND_URL}/storage/upload`, {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to upload file');
      }

      return await response.json();
    } catch (error) {
      console.error('R2 file upload failed:', error);
      throw error instanceof Error ? error : new Error('Failed to upload file');
    }
  }

  // Native-side multipart upload (no JS-bridge file read). Mirrors the
  // fetchWithAuth 401 → refresh → retry-once behavior.
  private async uploadFileNative(uri: string, options: R2UploadOptions): Promise<R2UploadResult> {
    const parameters: Record<string, string> = {
      unitId: options.unitId,
      fileName: options.fileName,
      contentType: options.contentType || 'application/octet-stream',
    };
    if (options.description) parameters.description = options.description;
    if (options.category) parameters.category = options.category;
    if (options.tags && options.tags.length > 0) parameters.tags = options.tags.join(',');

    const attempt = async (token: string | null) =>
      FileSystem.uploadAsync(`${BACKEND_URL}/storage/upload`, uri, {
        httpMethod: 'POST',
        uploadType: UPLOAD_TYPE_MULTIPART as any,
        fieldName: 'file',
        parameters,
        headers: { Authorization: token ? `Bearer ${token}` : '' },
      });

    let res = await attempt(await this.getAuthToken());
    if (res.status === 401) {
      res = await attempt(await this.refreshSession());
    }
    if (res.status < 200 || res.status >= 300) {
      let message = 'Failed to upload file';
      try {
        message = JSON.parse(res.body)?.message || message;
      } catch {
        // Non-JSON error body (proxy/413 HTML) — keep the generic message.
      }
      throw new Error(message);
    }
    return JSON.parse(res.body);
  }

  // Web-only upload with real byte progress + stall detection.
  private uploadFileWithProgress(
    file: File | Blob,
    options: R2UploadOptions,
    onProgress?: (fraction: number) => void,
  ): Promise<R2UploadResult> {
    const STALL_TIMEOUT_MS = 90_000;
    return new Promise(async (resolve, reject) => {
      try {
        const formData = new FormData();
        formData.append('file', file as File);
        formData.append('unitId', options.unitId);
        formData.append('fileName', options.fileName);
        formData.append('contentType', options.contentType || 'application/octet-stream');
        if (options.description) formData.append('description', options.description);
        if (options.category) formData.append('category', options.category);
        if (options.tags && options.tags.length > 0) formData.append('tags', options.tags.join(','));

        const headers = await this.getAuthHeaders();
        const xhr = new XMLHttpRequest();
        let settled = false;
        let stallTimer: ReturnType<typeof setTimeout> | null = null;

        const armStallTimer = () => {
          if (stallTimer) clearTimeout(stallTimer);
          stallTimer = setTimeout(() => {
            if (settled) return;
            settled = true;
            xhr.abort();
            reject(new Error('Upload stalled — no data sent for 90s. Check your connection and try again.'));
          }, STALL_TIMEOUT_MS);
        };

        xhr.upload.onprogress = (e) => {
          if (settled || !e.lengthComputable) return;
          armStallTimer();
          onProgress?.(Math.min(1, e.loaded / e.total));
        };
        xhr.onload = () => {
          if (settled) return;
          settled = true;
          if (stallTimer) clearTimeout(stallTimer);
          if (xhr.status >= 200 && xhr.status < 300) {
            onProgress?.(1);
            try {
              resolve(JSON.parse(xhr.responseText));
            } catch {
              reject(new Error('Upload completed but the server response was unreadable.'));
            }
          } else {
            let message = 'Failed to upload file';
            try {
              message = JSON.parse(xhr.responseText)?.message || message;
            } catch { /* keep default */ }
            reject(new Error(xhr.status === 413 ? 'File too large for the server to accept.' : message));
          }
        };
        xhr.onerror = () => {
          if (settled) return;
          settled = true;
          if (stallTimer) clearTimeout(stallTimer);
          reject(new Error('Network error during upload. Check your connection and try again.'));
        };
        xhr.onabort = () => {
          if (settled) return;
          settled = true;
          if (stallTimer) clearTimeout(stallTimer);
          reject(new Error('Upload cancelled.'));
        };

        xhr.open('POST', `${BACKEND_URL}/storage/upload`);
        if (headers.Authorization) xhr.setRequestHeader('Authorization', headers.Authorization);
        armStallTimer();
        onProgress?.(0);
        xhr.send(formData);
      } catch (error) {
        reject(error instanceof Error ? error : new Error('Failed to upload file'));
      }
    });
  }

  // Get file information and metadata
  async getFileInfo(fileId: string): Promise<{
    file: R2FileInfo;
    canEdit: boolean;
    canDelete: boolean;
    downloadUrl?: string;
  }> {
    try {
      const response = await this.fetchWithAuth(`${BACKEND_URL}/storage/file/${fileId}`, {
        method: 'GET',
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to get file information');
      }

      const result = await response.json();
      return result;
    } catch (error) {
      console.error('Failed to get R2 file info:', error);
      throw new Error('Unable to retrieve file information');
    }
  }

  // Get download URL for a file
  async getDownloadUrl(fileId: string, signal?: AbortSignal): Promise<{
    downloadUrl: string;
    fileName: string;
    fileType?: string;
    contentType?: string;
    sourceFileName?: string;
    fileSize?: number;
  }> {
    try {
      const response = await this.fetchWithAuth(`${BACKEND_URL}/storage/download-url/${fileId}`, {
        method: 'GET',
        signal,
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to get download URL');
      }

      return await response.json();
    } catch (error) {
      console.error('Failed to get R2 download URL:', error);
      throw new Error('Unable to retrieve download URL');
    }
  }

  // Update file metadata
  async updateFileMetadata(
    fileId: string,
    updates: {
      title?: string;
      description?: string;
      category?: 'NOTES' | 'CATS' | 'ASSIGNMENTS' | 'PAST_PAPERS' | 'REFERENCES' | 'EXAM' | 'OTHER';
      tags?: string[];
    }
  ): Promise<void> {
    try {
      const response = await this.fetchWithAuth(`${BACKEND_URL}/storage/file/${fileId}/update`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to update file metadata');
      }
    } catch (error) {
      console.error('Failed to update R2 file metadata:', error);
      throw new Error('Unable to update file');
    }
  }

  // Delete file
  async deleteFile(fileId: string): Promise<void> {
    try {
      const response = await this.fetchWithAuth(`${BACKEND_URL}/storage/file/${fileId}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to delete file');
      }
    } catch (error) {
      console.error('Failed to delete R2 file:', error);
      throw new Error('Unable to delete file');
    }
  }

  // Get unit files with pagination and filtering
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
    files: R2FileInfo[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    try {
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

      const response = await this.fetchWithAuth(`${BACKEND_URL}/storage/unit/${unitId}/files?${params}`, {
        method: 'GET',
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to get unit files');
      }

      return await response.json();
    } catch (error) {
      console.error('Failed to get R2 unit files:', error);
      throw new Error('Unable to retrieve files');
    }
  }

  // Check storage health
  async checkStorageHealth(): Promise<{
    accessible: boolean;
    bucket: {
      name: string;
      publicUrl: string;
      endpoint: string;
    };
  }> {
    try {
      const response = await this.fetchWithAuth(`${BACKEND_URL}/storage/health`, {
        method: 'GET',
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to check storage health');
      }

      return await response.json();
    } catch (error) {
      console.error('Failed to check R2 storage health:', error);
      throw new Error('Unable to check storage health');
    }
  }

  // Helper method to determine file type from MIME type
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

  // Helper method to format file size
  formatFileSize(bytes: number): string {
    if (bytes === 0) return '0 Bytes';
    
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }
}

// Singleton instance
export const r2FileUploadService = new R2FileUploadService();
