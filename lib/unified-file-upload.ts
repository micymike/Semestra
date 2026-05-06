// Unified File Upload Service for Semestra
// Gradually migrates from current implementation to R2 storage
// Maintains backward compatibility during transition

import { r2FileUploadService, FileCategory } from './r2-file-upload';

// Configuration flag - can be controlled via environment variable
const USE_R2_STORAGE = true; // Set to true to enable R2 storage

// Re-export interfaces for backward compatibility
export interface UploadOptions {
  unitId: string;
  uploaderId: string;
  fileName: string;
  description?: string;
  category?: FileCategory;
  tags?: string[];
}

export interface UploadResult {
  fileId: string;
  secureUrl: string;
  publicId: string;
  fileType: string;
  fileSize: number;
  extractedText?: string;
  previewUrl: string;
}

export interface FileInfo {
  file: any;
  canEdit: boolean;
  canDelete: boolean;
  previewUrl: string;
  downloadUrl: string;
}

export interface UnitFilesResult {
  files: any[];
  total: number;
  page: number;
  totalPages: number;
}

class UnifiedFileUploadService {
  private isR2Enabled: boolean;

  constructor() {
    this.isR2Enabled = USE_R2_STORAGE;
    console.log(`File Upload Service: Using ${this.isR2Enabled ? 'R2' : 'current'} storage`);
  }

  // Switch to R2 storage (can be called at runtime)
  enableR2Storage(): void {
    this.isR2Enabled = true;
    console.log('Switched to R2 storage for new uploads');
  }

  // Switch back to current storage (for rollback)
  disableR2Storage(): void {
    this.isR2Enabled = false;
    console.log('Switched back to current storage');
  }

  // Get current storage mode
  getStorageMode(): 'r2' | 'current' {
    return this.isR2Enabled ? 'r2' : 'current';
  }

  // Generate upload URL - routes to appropriate service
  async generateUploadUrl(options: UploadOptions): Promise<any> {
    if (this.isR2Enabled) {
      // Convert to R2 options and call R2 service
      const r2Options = {
        unitId: options.unitId,
        fileName: options.fileName,
        contentType: 'application/octet-stream', // Will be updated when file is uploaded
        description: options.description,
        category: options.category as FileCategory,
        tags: options.tags,
      };
      return await r2FileUploadService.generateUploadUrl(r2Options);
    } else {
      // Import and use current service
      const { fileUploadService } = await import('./file-upload');
      // Map category types for current service
      const currentOptions = {
        ...options,
        category: (options.category === 'ASSIGNMENTS' ? 'ASSIGNMENT' :
                 options.category === 'CATS' ? 'ASSIGNMENT' : // Map CATS to ASSIGNMENT for current service
                 options.category === 'PAST_PAPERS' ? 'ASSIGNMENT' : // Map PAST_PAPERS to ASSIGNMENT for current service
                 options.category === 'REFERENCES' ? 'ASSIGNMENT' : // Map REFERENCES to ASSIGNMENT for current service
                 options.category === 'ASSIGNMENT' ? 'ASSIGNMENT' :
                 options.category === 'EXAM' ? 'EXAM' :
                 options.category === 'SLIDES' ? 'SLIDES' :
                 options.category === 'OTHER' ? 'OTHER' :
                 options.category === 'NOTES' ? 'NOTES' :
                 'ASSIGNMENT') as 'NOTES' | 'ASSIGNMENT' | 'EXAM' | 'SLIDES' | 'OTHER', // Type cast for current service
      };
      return await fileUploadService.generateUploadUrl(currentOptions);
    }
  }

  // Upload file - routes to appropriate service
  async uploadFile(file: File | Buffer | string, options: UploadOptions): Promise<UploadResult> {
    if (this.isR2Enabled) {
      // Handle R2 upload
      const r2Options = {
        unitId: options.unitId,
        fileName: options.fileName,
        contentType: (file as File).type || 'application/octet-stream',
        description: options.description,
        category: options.category as FileCategory,
        tags: options.tags,
      };
      const r2Result = await r2FileUploadService.uploadFile(file as any, r2Options);

      // Convert R2 result to expected format
      return {
        fileId: r2Result.fileId,
        secureUrl: r2Result.publicUrl,
        publicId: r2Result.key,
        fileType: r2FileUploadService.getFileTypeFromMimeType(
          typeof file === 'string' ? 'application/octet-stream' : (file as File).type || 'application/octet-stream'
        ),
        fileSize: typeof file === 'string' ? 0 : (file as File).size || 0,
        previewUrl: r2Result.publicUrl, // R2 public URLs serve as preview URLs
      };
    } else {
      // Use current service
      const { fileUploadService } = await import('./file-upload');
      // Map category types for current service
      const currentOptions = {
        ...options,
        category: (options.category === 'ASSIGNMENTS' ? 'ASSIGNMENT' :
                 options.category === 'CATS' ? 'ASSIGNMENT' :
                 options.category === 'PAST_PAPERS' ? 'ASSIGNMENT' :
                 options.category === 'REFERENCES' ? 'ASSIGNMENT' :
                 options.category === 'ASSIGNMENT' ? 'ASSIGNMENT' :
                 options.category === 'EXAM' ? 'EXAM' :
                 options.category === 'SLIDES' ? 'SLIDES' :
                 options.category === 'OTHER' ? 'OTHER' :
                 options.category === 'NOTES' ? 'NOTES' :
                 'ASSIGNMENT') as 'NOTES' | 'ASSIGNMENT' | 'EXAM' | 'SLIDES' | 'OTHER',
      };
      return await fileUploadService.uploadFile(file as Buffer, currentOptions);
    }
  }

  // Get file information
  async getFileInfo(fileId: string, userId?: string): Promise<FileInfo> {
    if (this.isR2Enabled) {
      const r2Result = await r2FileUploadService.getFileInfo(fileId);
      
      // Always get a fresh presigned download URL for R2 files (avoids 401)
      let downloadUrl = '';
      try {
        const downloadResult = await r2FileUploadService.getDownloadUrl(fileId);
        downloadUrl = downloadResult.downloadUrl;
      } catch (error) {
        console.error('Failed to get presigned download URL:', error);
        // Fall back to public URL from file info
        downloadUrl = r2Result.file.file_url || '';
      }

      return {
        file: r2Result.file,
        canEdit: r2Result.canEdit,
        canDelete: r2Result.canDelete,
        previewUrl: downloadUrl || r2Result.file.file_url || '',
        downloadUrl: downloadUrl || r2Result.file.file_url || '',
      };
    } else {
      // Use current service
      const { fileUploadService } = await import('./file-upload');
      return await fileUploadService.getFileInfo(fileId, userId || '');
    }
  }

  // Update file metadata
  async updateFileMetadata(
    fileId: string,
    userId: string,
    updates: {
      title?: string;
      description?: string;
      category?: FileCategory;
      tags?: string[];
    }
  ): Promise<void> {
    if (this.isR2Enabled) {
      await r2FileUploadService.updateFileMetadata(fileId, updates as any);
    } else {
      const { fileUploadService } = await import('./file-upload');
      // Map category types for current service
      const mappedUpdates = {
        ...updates,
        category: (updates.category === 'ASSIGNMENTS' ? 'ASSIGNMENT' : 
                 updates.category === 'ASSIGNMENT' ? 'ASSIGNMENT' :
                 updates.category === 'CATS' ? 'ASSIGNMENT' :
                 updates.category === 'PAST_PAPERS' ? 'ASSIGNMENT' :
                 updates.category === 'REFERENCES' ? 'ASSIGNMENT' :
                 updates.category === 'EXAM' ? 'EXAM' :
                 updates.category === 'SLIDES' ? 'SLIDES' :
                 updates.category === 'OTHER' ? 'OTHER' :
                 updates.category === 'NOTES' ? 'NOTES' :
                 'ASSIGNMENT') as 'NOTES' | 'ASSIGNMENT' | 'EXAM' | 'SLIDES' | 'OTHER',
      };
      await fileUploadService.updateFileMetadata(fileId, userId, mappedUpdates);
    }
  }

  // Delete file
  async deleteFile(fileId: string, userId?: string): Promise<void> {
    if (this.isR2Enabled) {
      await r2FileUploadService.deleteFile(fileId);
    } else {
      const { fileUploadService } = await import('./file-upload');
      await fileUploadService.deleteFile(fileId, userId || '');
    }
  }

  // Get unit files
  async getUnitFiles(
    unitId: string,
    userId: string,
    options: {
      page?: number;
      limit?: number;
      category?: string;
      search?: string;
      sortBy?: 'createdAt' | 'title' | 'downloadCount';
      sortOrder?: 'asc' | 'desc';
    } = {}
  ): Promise<UnitFilesResult> {
    if (this.isR2Enabled) {
      // Use BaasService (Supabase) for fetching files since R2 backend has schema issues
      // R2 is still used for uploads via unifiedFileUploadService.uploadFile()
      const { BaasService } = await import('./baas-service');
      const result = await BaasService.getUnitFiles(unitId);
      return {
        files: result.files || [],
        total: result.total || 0,
        page: 1,
        totalPages: 1,
      };
    } else {
      const { fileUploadService } = await import('./file-upload');
      return await fileUploadService.getUnitFiles(unitId, userId, options);
    }
  }

  // Check storage health (R2 only)
  async checkStorageHealth(): Promise<any> {
    if (this.isR2Enabled) {
      return await r2FileUploadService.checkStorageHealth();
    } else {
      return { status: 'Current storage - no health check available' };
    }
  }

  // Migration utilities
  async migrateFileToR2(fileId: string): Promise<boolean> {
    try {
      // This would be implemented when we have migration endpoints
      console.log(`File migration not yet implemented for ${fileId}`);
      return false;
    } catch (error) {
      console.error('Failed to migrate file to R2:', error);
      return false;
    }
  }

  // Get migration status
  async getMigrationStatus(): Promise<{
    total: number;
    completed: number;
    pending: number;
    failed: number;
  }> {
    try {
      // This would call the migration status endpoint
      return {
        total: 0,
        completed: 0,
        pending: 0,
        failed: 0,
      };
    } catch (error) {
      console.error('Failed to get migration status:', error);
      return {
        total: 0,
        completed: 0,
        pending: 0,
        failed: 0,
      };
    }
  }

  // Helper methods
  getFileTypeFromMimeType(mimeType: string): string {
    return r2FileUploadService.getFileTypeFromMimeType(mimeType);
  }

  formatFileSize(bytes: number): string {
    return r2FileUploadService.formatFileSize(bytes);
  }
}

// Export singleton instance
export const unifiedFileUploadService = new UnifiedFileUploadService();

// Also export the R2 service for direct access if needed
export { r2FileUploadService };

// Backward compatibility - export as default
export default unifiedFileUploadService;
