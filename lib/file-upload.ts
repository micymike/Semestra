// File Upload Service for Semestra
// Handles secure file uploads to R2 with unit-specific organization

// Note: This service has been migrated to use Backblaze R2 backend
// The Prisma client imports have been removed as we now use Supabase

interface UploadOptions {
  unitId: string;
  uploaderId: string;
  fileName: string;
  description?: string;
  category?: 'NOTES' | 'ASSIGNMENT' | 'EXAM' | 'SLIDES' | 'OTHER';
  tags?: string[];
}

interface UploadResult {
  fileId: string;
  secureUrl: string;
  publicId: string;
  fileType: string;
  fileSize: number;
  extractedText?: string;
  previewUrl: string;
}

class FileUploadService {
  // This service has been deprecated in favor of the R2 backend implementation
  // All file upload functionality is now handled by the backend API
  
  async generateUploadUrl(options: UploadOptions): Promise<{
    uploadUrl: string;
    signature: string;
    timestamp: number;
    apiKey: string;
    cloudName: string;
    params: Record<string, any>;
  }> {
    throw new Error('This service has been migrated to R2 backend. Use the unified file upload service instead.');
  }

  async uploadFile(
    fileBuffer: Buffer,
    options: UploadOptions
  ): Promise<UploadResult> {
    throw new Error('This service has been migrated to R2 backend. Use the unified file upload service instead.');
  }

  async getFileInfo(fileId: string, userId: string): Promise<{
    file: any;
    canEdit: boolean;
    canDelete: boolean;
    previewUrl: string;
    downloadUrl: string;
  }> {
    throw new Error('This service has been migrated to R2 backend. Use the unified file upload service instead.');
  }

  async updateFileMetadata(
    fileId: string,
    userId: string,
    updates: {
      title?: string;
      description?: string;
      category?: 'NOTES' | 'ASSIGNMENT' | 'EXAM' | 'SLIDES' | 'OTHER';
      tags?: string[];
    }
  ): Promise<void> {
    throw new Error('This service has been migrated to R2 backend. Use the unified file upload service instead.');
  }

  async deleteFile(fileId: string, userId: string): Promise<void> {
    throw new Error('This service has been migrated to R2 backend. Use the unified file upload service instead.');
  }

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
  ): Promise<{
    files: any[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    throw new Error('This service has been migrated to R2 backend. Use the unified file upload service instead.');
  }
}

// Singleton instance
export const fileUploadService = new FileUploadService();
