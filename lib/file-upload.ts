// File Upload Service for Semestra
// Handles secure file uploads to Cloudinary with unit-specific presets

import { PrismaClient } from '@prisma/client';
import { cloudinaryClient } from './cloudinary';

const prisma = new PrismaClient();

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
  // Generate signed upload URL for client-side uploads
  async generateUploadUrl(options: UploadOptions): Promise<{
    uploadUrl: string;
    signature: string;
    timestamp: number;
    apiKey: string;
    cloudName: string;
    params: Record<string, any>;
  }> {
    try {
      // Verify user has access to the unit
      const enrollment = await prisma.unitEnrollment.findUnique({
        where: {
          userId_unitId: {
            userId: options.uploaderId,
            unitId: options.unitId,
          },
        },
      });

      if (!enrollment) {
        throw new Error('User not enrolled in this unit');
      }

      // Get unit information
      const unit = await prisma.unit.findUnique({
        where: { id: options.unitId },
        include: { semester: true },
      });

      if (!unit) {
        throw new Error('Unit not found');
      }

      // Create unit-specific upload preset
      const presetName = await cloudinaryClient.createUnitUploadPreset(
        options.unitId,
        unit.name
      );

      // Generate signed upload URL
      const signedUpload = cloudinaryClient.generateSignedUploadUrl(presetName, {
        context: {
          uploaderId: options.uploaderId,
          unitId: options.unitId,
          unitName: unit.name,
          category: options.category || 'OTHER',
          tags: options.tags?.join(',') || '',
          platform: 'semestra',
        },
        folder: `semestra/units/${options.unitId}`,
        public_id: `${options.unitId}/${Date.now()}_${options.fileName}`,
      });

      return signedUpload;
    } catch (error) {
      console.error('Failed to generate upload URL:', error);
      throw new Error('Unable to generate upload URL');
    }
  }

  // Handle server-side file upload (for mobile app direct uploads)
  async uploadFile(
    fileBuffer: Buffer,
    options: UploadOptions
  ): Promise<UploadResult> {
    try {
      // Verify user permissions
      await this.verifyUploadPermissions(options.uploaderId, options.unitId);

      // Upload to Cloudinary
      const cloudinaryResult = await cloudinaryClient.uploadFile(
        fileBuffer,
        options.fileName,
        options.unitId,
        {
          uploaderId: options.uploaderId,
          category: options.category,
          tags: options.tags,
        }
      );

      // Create file record in database
      const fileRecord = await prisma.file.create({
        data: {
          id: `file_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
          unitId: options.unitId,
          uploaderId: options.uploaderId,
          title: options.fileName,
          description: options.description || cloudinaryResult.ocr?.substring(0, 500) || '',
          fileUrl: cloudinaryResult.secureUrl,
          fileType: cloudinaryResult.resourceType.toUpperCase() as string,
          fileSize: cloudinaryResult.metadata?.size || fileBuffer.length,
          tags: options.tags || [],
          category: options.category || 'OTHER',
        },
      });

      // Generate preview URL
      const previewUrl = cloudinaryResult.resourceType === 'image' 
        ? cloudinaryResult.secureUrl
        : cloudinaryClient.generatePdfPreviewUrl(cloudinaryResult.publicId);

      return {
        fileId: fileRecord.id,
        secureUrl: cloudinaryResult.secureUrl,
        publicId: cloudinaryResult.publicId,
        fileType: cloudinaryResult.resourceType.toUpperCase() as string,
        fileSize: fileRecord.fileSize || 0,
        extractedText: cloudinaryResult.ocr,
        previewUrl,
      };
    } catch (error) {
      console.error('File upload failed:', error);
      throw new Error('Failed to upload file');
    }
  }

  // Get file information and metadata
  async getFileInfo(fileId: string, userId: string): Promise<{
    file: any;
    canEdit: boolean;
    canDelete: boolean;
    previewUrl: string;
    downloadUrl: string;
  }> {
    try {
      const file = await prisma.file.findUnique({
        where: { id: fileId },
        include: {
          unit: {
            include: {
              enrollments: {
                where: { userId },
                select: { role: true },
              },
            },
          },
        },
      });

      if (!file) {
        throw new Error('File not found');
      }

      // Check if user has access to this unit
      const userEnrollment = file.unit.enrollments[0];
      if (!userEnrollment) {
        throw new Error('Access denied');
      }

      // Determine permissions
      const canEdit = userEnrollment.role === 'CLASS_REP' || 
                     userEnrollment.role === 'LECTURER' || 
                     file.uploaderId === userId;
      
      const canDelete = userEnrollment.role === 'CLASS_REP' || 
                       userEnrollment.role === 'LECTURER' || 
                       file.uploaderId === userId;

      // Generate URLs
      const publicId = this.extractPublicIdFromUrl(file.fileUrl);
      const previewUrl = file.fileType === 'IMAGE' 
        ? file.fileUrl
        : cloudinaryClient.generatePdfPreviewUrl(publicId);
      
      const downloadUrl = cloudinaryClient.getOptimizedUrl(publicId, {
        format: file.fileType.toLowerCase(),
        quality: 90,
      });

      return {
        file,
        canEdit,
        canDelete,
        previewUrl,
        downloadUrl,
      };
    } catch (error) {
      console.error('Failed to get file info:', error);
      throw new Error('Unable to retrieve file information');
    }
  }

  // Update file metadata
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
    try {
      const file = await prisma.file.findUnique({
        where: { id: fileId },
        include: {
          unit: {
            include: {
              enrollments: {
                where: { userId },
                select: { role: true },
              },
            },
          },
        },
      });

      if (!file) {
        throw new Error('File not found');
      }

      const userEnrollment = file.unit.enrollments[0];
      if (!userEnrollment) {
        throw new Error('Access denied');
      }

      // Check edit permissions
      const canEdit = userEnrollment.role === 'CLASS_REP' || 
                     userEnrollment.role === 'LECTURER' || 
                     file.uploaderId === userId;

      if (!canEdit) {
        throw new Error('Insufficient permissions to edit file');
      }

      // Update file
      await prisma.file.update({
        where: { id: fileId },
        data: updates,
      });
    } catch (error) {
      console.error('Failed to update file metadata:', error);
      throw new Error('Unable to update file');
    }
  }

  // Delete file
  async deleteFile(fileId: string, userId: string): Promise<void> {
    try {
      const file = await prisma.file.findUnique({
        where: { id: fileId },
        include: {
          unit: {
            include: {
              enrollments: {
                where: { userId },
                select: { role: true },
              },
            },
          },
        },
      });

      if (!file) {
        throw new Error('File not found');
      }

      const userEnrollment = file.unit.enrollments[0];
      if (!userEnrollment) {
        throw new Error('Access denied');
      }

      // Check delete permissions
      const canDelete = userEnrollment.role === 'CLASS_REP' || 
                       userEnrollment.role === 'LECTURER' || 
                       file.uploaderId === userId;

      if (!canDelete) {
        throw new Error('Insufficient permissions to delete file');
      }

      // Delete from Cloudinary
      const publicId = this.extractPublicIdFromUrl(file.fileUrl);
      await cloudinaryClient.deleteFile(publicId);

      // Delete from database (cascades to embeddings)
      await prisma.file.delete({
        where: { id: fileId },
      });
    } catch (error) {
      console.error('Failed to delete file:', error);
      throw new Error('Unable to delete file');
    }
  }

  // Get unit files with pagination and filtering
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
    try {
      // Verify user access
      const enrollment = await prisma.unitEnrollment.findUnique({
        where: {
          userId_unitId: {
            userId,
            unitId,
          },
        },
      });

      if (!enrollment) {
        throw new Error('Access denied');
      }

      const page = options.page || 1;
      const limit = Math.min(options.limit || 20, 50); // Max 50 files per page
      const skip = (page - 1) * limit;

      // Build where clause
      const where: any = { unitId };
      
      if (options.category && options.category !== 'ALL') {
        where.category = options.category;
      }
      
      if (options.search) {
        where.OR = [
          { title: { contains: options.search, mode: 'insensitive' } },
          { description: { contains: options.search, mode: 'insensitive' } },
          { tags: { hasSome: [options.search] } },
        ];
      }

      // Build order by
      const orderBy: any = {};
      const sortField = options.sortBy || 'createdAt';
      const sortOrder = options.sortOrder || 'desc';
      orderBy[sortField] = sortOrder;

      // Get files and total count
      const [files, total] = await Promise.all([
        prisma.file.findMany({
          where,
          orderBy,
          skip,
          take: limit,
          include: {
            uploader: {
              select: { id: true, fullName: true },
            },
          },
        }),
        prisma.file.count({ where }),
      ]);

      const totalPages = Math.ceil(total / limit);

      return {
        files,
        total,
        page,
        totalPages,
      };
    } catch (error) {
      console.error('Failed to get unit files:', error);
      throw new Error('Unable to retrieve files');
    }
  }

  // Helper methods
  private async verifyUploadPermissions(userId: string, unitId: string): Promise<void> {
    const enrollment = await prisma.unitEnrollment.findUnique({
      where: {
        userId_unitId: {
          userId,
          unitId,
        },
      },
    });

    if (!enrollment) {
      throw new Error('User not enrolled in this unit');
    }
  }

  private extractPublicIdFromUrl(url: string): string {
    // Extract public ID from Cloudinary URL
    // Example: https://res.cloudinary.com/cloud_name/image/upload/v1234567890/folder/public_id.jpg
    const urlParts = url.split('/');
    const uploadIndex = urlParts.indexOf('upload');
    
    if (uploadIndex !== -1 && urlParts.length > uploadIndex + 2) {
      // Remove version number if present
      const pathParts = urlParts.slice(uploadIndex + 2);
      const publicIdWithVersion = pathParts.join('/');
      
      // Remove version number (starts with v followed by digits)
      return publicIdWithVersion.replace(/^v\d+\//, '');
    }
    
    return url;
  }
}

// Singleton instance
export const fileUploadService = new FileUploadService();
