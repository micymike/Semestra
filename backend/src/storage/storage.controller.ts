import {
  Controller,
  Post,
  Get,
  Delete,
  Body,
  Param,
  Query,
  UploadedFile,
  UseInterceptors,
  BadRequestException,
  HttpException,
  UnauthorizedException,
  InternalServerErrorException,
  Logger,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request, Response } from 'express';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { Throttle } from '@nestjs/throttler';
import { isValidPreviewRange, previewContentType } from './preview-content';
import { FileInterceptor } from '@nestjs/platform-express';
import { R2Service, R2UploadOptions, R2UploadResult } from './r2.service';
import { SupabaseService, FileRecord } from '../supabase/supabase.service';
import { QuotaService } from './quota.service';
import { safePublicMessage } from '../common/safe-error';

/**
 * Titles sometimes arrive URL-encoded (%20 for spaces) when the client took
 * the name from an encoded URL/picker URI. Decode defensively so encoded
 * titles never reach the database again. Falls back to the original.
 */
function decodeFileTitle(name: string): string {
  if (!name || !name.includes('%')) return name;
  let cur = name;
  try {
    for (let i = 0; i < 5; i++) {
      const next = decodeURIComponent(cur);
      if (next === cur) break;
      cur = next;
    }
  } catch {
    return name;
  }
  return cur;
}

export interface UploadFileDto {
  unitId: string;
  fileName: string;
  contentType: string;
  description?: string;
  category?: 'NOTES' | 'CATS' | 'ASSIGNMENTS' | 'PAST_PAPERS' | 'REFERENCES' | 'EXAM' | 'OTHER';
  tags?: string[];
}

export interface GenerateUploadUrlDto extends UploadFileDto {}

export interface UpdateFileDto {
  title?: string;
  description?: string;
  category?: 'NOTES' | 'CATS' | 'ASSIGNMENTS' | 'PAST_PAPERS' | 'REFERENCES' | 'EXAM' | 'OTHER';
  tags?: string[];
}

@Controller('storage')
export class StorageController {
  private readonly logger = new Logger(StorageController.name);

  constructor(
    private readonly r2Service: R2Service,
    private readonly supabaseService: SupabaseService,
    private readonly configService: ConfigService,
    private readonly quotaService: QuotaService,
  ) {}

  /**
   * Generate presigned URL for direct upload
   */
  @Post('generate-upload-url')
  async generateUploadUrl(@Body() body: GenerateUploadUrlDto, @Req() request: Request) {
    try {
      // Verify user authorization and unit enrollment
      const authHeader = this.extractAuthHeader(request);
      const user = await this.supabaseService.getCurrentUser(authHeader);
      
      if (!user) {
        throw new UnauthorizedException('User not authenticated');
      }

      // Check if user is enrolled in the unit
      const isEnrolled = await this.supabaseService.isUserEnrolledInUnit(
        user.id,
        body.unitId,
      );

      if (!isEnrolled) {
        throw new UnauthorizedException('User not enrolled in this unit');
      }

      // Generate presigned URL
      const options: R2UploadOptions = {
        unitId: body.unitId,
        fileName: body.fileName,
        contentType: body.contentType,
        metadata: {
          uploaderId: user.id,
          description: body.description || '',
          category: body.category || 'OTHER',
          tags: body.tags?.join(',') || '',
        },
      };

      const result = await this.r2Service.generatePresignedUploadUrl(options);

      // Create file record in database
      const fileId = await this.supabaseService.createFileRecord({
        id: result.fileId,
        unitId: body.unitId,
        uploaderId: user.id,
        title: decodeFileTitle(body.fileName),
        description: body.description,
        fileUrl: result.publicUrl,
        fileType: this.getFileTypeFromContentType(body.contentType),
        category: body.category,
        tags: body.tags || [],
        publicId: result.key, // Store R2 key as public_id for migration compatibility
        processingStatus: 'pending',
      });

      this.logger.log(`Generated upload URL for file: ${fileId}`);

      return {
        success: true,
        uploadUrl: result.uploadUrl,
        publicUrl: result.publicUrl,
        fileId: result.fileId,
        key: result.key,
      };
    } catch (error) {
      this.logger.error('Failed to generate upload URL', error);
      throw new InternalServerErrorException(
        `Failed to generate upload URL: ${error.message}`,
      );
    }
  }

  /**
   * Generate a Supabase Storage signed upload URL for direct client upload.
   *
   * This replaces the `create-upload-url` edge function (single runtime to
   * babysit, real auth + enrollment checks instead of skipped debug auth).
   * Same contract the app already speaks: POST {fileName, unitId, fileSize?,
   * contentType?} -> {uploadUrl, path, publicUrl}. The client PUTs the bytes
   * to uploadUrl, then uses publicUrl (e.g. announcement image_url).
   */
  @Post('supabase-upload-url')
  async getSupabaseUploadUrl(
    @Body() body: { fileName: string; unitId: string; fileSize?: number; contentType?: string },
    @Req() request: Request,
  ) {
    try {
      const authHeader = this.extractAuthHeader(request);
      const user = await this.supabaseService.getCurrentUser(authHeader);

      if (!user) {
        throw new UnauthorizedException('User not authenticated');
      }

      if (!body?.fileName || !body?.unitId) {
        throw new BadRequestException('fileName and unitId are required');
      }

      const isEnrolled = await this.supabaseService.isUserEnrolledInUnit(
        user.id,
        body.unitId,
      );

      if (!isEnrolled) {
        throw new UnauthorizedException('User not enrolled in this unit');
      }

      const timestamp = Date.now();
      const sanitizedName = String(body.fileName).replace(/[^a-zA-Z0-9.-]/g, '_');
      const fileName = `${timestamp}_${sanitizedName}`;
      const path = `units/${body.unitId}/${fileName}`;

      const { data, error } = await this.supabaseService
        .getClient()
        .storage.from('files')
        .createSignedUploadUrl(path);

      if (error || !data?.signedUrl) {
        throw new InternalServerErrorException(
          `Failed to generate upload URL: ${error?.message || 'unknown storage error'}`,
        );
      }

      // The storage client points at the internal gateway; clients need the
      // public host for PUT/GET.
      const publicBase = (this.configService.get<string>('SUPABASE_URL') || '').replace(/\/$/, '');
      const uploadUrl = data.signedUrl.replace(/^https?:\/\/[^/]+/, publicBase);
      const publicUrl = `${publicBase}/storage/v1/object/public/files/${path}`;

      this.logger.log(`Supabase upload URL issued for unit ${body.unitId} by ${user.id}`);

      return { uploadUrl, path, publicUrl };
    } catch (error) {
      if (error instanceof UnauthorizedException || error instanceof BadRequestException) throw error;
      this.logger.error('Failed to generate Supabase upload URL', error);
      throw new InternalServerErrorException(
        safePublicMessage(error, 'Failed to generate upload URL. Please try again.', 'storage'),
      );
    }
  }

  /**
   * Direct file upload (for mobile apps)
   */
  @Post('upload')
  @UseInterceptors(FileInterceptor('file'))
  async uploadFile(
    @UploadedFile() file: Express.Multer.File,
    @Body() body: UploadFileDto,
    @Req() request: Request,
  ) {
    try {
      if (!file) {
        throw new BadRequestException('No file provided');
      }

      // Verify user authorization and unit enrollment
      const authHeader = this.extractAuthHeader(request);
      const user = await this.supabaseService.getCurrentUser(authHeader);
      
      if (!user) {
        throw new UnauthorizedException('User not authenticated');
      }

      // Check if user is enrolled in the unit
      const isEnrolled = await this.supabaseService.isUserEnrolledInUnit(
        user.id,
        body.unitId,
      );

      if (!isEnrolled) {
        throw new UnauthorizedException('User not enrolled in this unit');
      }

      // Quota first: refuse before burning R2 + extraction on an over-limit file.
      await this.quotaService.assertFits(user.id, file.size);

      // Upload to R2
      const options: R2UploadOptions = {
        unitId: body.unitId,
        fileName: body.fileName,
        contentType: body.contentType,
        metadata: {
          uploaderId: user.id,
          description: body.description || '',
          category: body.category || 'OTHER',
          tags: body.tags?.join(',') || '',
        },
      };

      const result = await this.r2Service.uploadFile(file.buffer, options);

      // Create file record in database
      // Oct 10: 'pending' (was 'completed') — extraction/embedding runs async
      // via /file-extraction/process + the 30-min cron. Marking completed here
      // stranded 20+ files with no text (they looked done but were never
      // processed). Pending + no-text rows are now swept by the cron.
      const fileId = await this.supabaseService.createFileRecord({
        id: result.fileId,
        unitId: body.unitId,
        uploaderId: user.id,
        title: decodeFileTitle(body.fileName),
        description: body.description,
        fileUrl: result.publicUrl,
        fileType: this.getFileTypeFromContentType(body.contentType),
        fileSize: file.size,
        category: body.category,
        tags: body.tags || [],
        publicId: result.key, // Store R2 key as public_id for migration compatibility
        processingStatus: 'pending',
      });

      this.logger.log(`File uploaded successfully: ${fileId}`);

      return {
        success: true,
        fileId: result.fileId,
        fileUrl: result.publicUrl,
        publicUrl: result.publicUrl,
        key: result.key,
        etag: result.etag,
      };
    } catch (error) {
      // Quota/auth errors already carry the right status: rethrow before the
      // error log so routine 413s don't spam the error stream.
      if (error instanceof HttpException) throw error;
      this.logger.error('Failed to upload file', error);
      throw new InternalServerErrorException(
        `Failed to upload file: ${error.message}`,
      );
    }
  }

  /**
   * Get download URL for a file
   */
  @Get('quota')
  async getQuota(@Req() request: Request) {
    const authHeader = this.extractAuthHeader(request);
    const user = await this.supabaseService.getCurrentUser(authHeader);
    if (!user) {
      throw new UnauthorizedException('User not authenticated');
    }
    return this.quotaService.getQuota(user.id);
  }

  @Get('download-url/:fileId')
  async getDownloadUrl(@Req() request: Request, @Param('fileId') fileId: string, @Query('fileUrl') fileUrl?: string) {
    try {
      // Verify user authorization
      const authHeader = this.extractAuthHeader(request);
      const user = await this.supabaseService.getCurrentUser(authHeader);
      
      if (!user) {
        throw new UnauthorizedException('User not authenticated');
      }

      // Get file record
      const fileRecord = await this.supabaseService.getFileRecord(fileId);
      
      if (!fileRecord) {
        throw new BadRequestException('File not found');
      }

      // Check if user has access to this unit
      const isEnrolled = await this.supabaseService.isUserEnrolledInUnit(
        user.id,
        fileRecord.unit_id,
      );

      if (!isEnrolled) {
        throw new UnauthorizedException('Access denied');
      }

      // Extract key from file URL or public_id
      let key: string;
      if (fileRecord.public_id) {
        key = fileRecord.public_id;
      } else {
        try {
          key = this.r2Service.extractKeyFromUrl(fileRecord.file_url);
        } catch (error) {
          this.logger.error('Failed to extract key from file URL', error);
          throw new BadRequestException('Invalid file URL format');
        }
      }
      
      // Generate presigned download URL
      const downloadUrl = await this.r2Service.generatePresignedDownloadUrl(key, 3600, fileRecord.file_type);
      let contentType = previewContentType(fileRecord.file_type, key);
      if (contentType === 'application/octet-stream') {
        try {
          const metadata = await this.r2Service.getFileMetadata(key);
          contentType = previewContentType(metadata.ContentType, key);
        } catch { /* Keep legacy links usable if metadata lookup is unavailable. */ }
      }

      return {
        success: true,
        downloadUrl,
        fileId,
        fileName: fileRecord.title,
        fileType: fileRecord.file_type,
        contentType,
        sourceFileName: key.split('/').pop(),
        fileSize: fileRecord.file_size,
      };
    } catch (error) {
      if (error instanceof UnauthorizedException || error instanceof BadRequestException) throw error;
      this.logger.error('Failed to get download URL', error);
      throw new InternalServerErrorException(
        `Failed to get download URL: ${error.message}`,
      );
    }
  }

  /** Stream a private document only after verifying unit enrollment. */
  @Get('preview/:fileId')
  @Throttle({ default: { limit: 240, ttl: 60000 } })
  async previewFile(@Req() request: Request, @Param('fileId') fileId: string, @Res() response: Response) {
    const range = request.headers.range;
    if (!isValidPreviewRange(range)) throw new HttpException('Choose a valid document range.', 416);
    const user = await this.supabaseService.getCurrentUser(this.extractAuthHeader(request));
    if (!user) throw new UnauthorizedException('Sign in to read this document.');
    const file = await this.supabaseService.getFileRecord(fileId);
    if (!file) throw new BadRequestException('File not found');
    if (!(await this.supabaseService.isUserEnrolledInUnit(user.id, file.unit_id))) throw new UnauthorizedException('Access denied');
    const key = file.public_id || this.r2Service.extractKeyFromUrl(file.file_url);
    const controller = new AbortController();
    const cancel = () => { if (!response.writableEnded) controller.abort(); };
    request.once('aborted', cancel); response.once('close', cancel);
    try {
      const object = await this.r2Service.getPreviewStream(key, range, AbortSignal.any([controller.signal, AbortSignal.timeout(120000)]));
      const body = object.Body as Readable;
      if (!body || typeof body.pipe !== 'function') throw new Error('Document stream unavailable');
      response.status(object.ContentRange ? 206 : 200);
      response.setHeader('Cache-Control', 'private, no-store');
      response.setHeader('Content-Type', previewContentType(object.ContentType, key));
      response.setHeader('Content-Disposition', 'inline');
      response.setHeader('X-Content-Type-Options', 'nosniff');
      response.setHeader('Accept-Ranges', 'bytes');
      if (object.ContentRange) response.setHeader('Content-Range', object.ContentRange);
      if (object.ContentLength !== undefined) response.setHeader('Content-Length', object.ContentLength);
      await pipeline(body, response);
    } catch (error) {
      if (controller.signal.aborted) return;
      if (response.headersSent) { response.destroy(); return; }
      if ((error as any)?.$metadata?.httpStatusCode === 416) throw new HttpException('Requested document range is unavailable.', 416);
      this.logger.warn('Document preview stream unavailable');
      throw new InternalServerErrorException('We couldn’t open this document. Please refresh and try again.');
    } finally { request.off('aborted', cancel); response.off('close', cancel); }
  }

  /** Get file information. */
  @Get('file/:fileId')
  async getFileInfo(@Req() request: Request, @Param('fileId') fileId: string) {
    try {
      // Verify user authorization
      const authHeader = this.extractAuthHeader(request);
      const user = await this.supabaseService.getCurrentUser(authHeader);
      
      if (!user) {
        throw new UnauthorizedException('User not authenticated');
      }

      // Get file record with unit info
      const fileRecord = await this.supabaseService.getFileRecordWithUnit(fileId);
      
      if (!fileRecord) {
        throw new BadRequestException('File not found');
      }

      // Check if user has access to this unit
      const isEnrolled = await this.supabaseService.isUserEnrolledInUnit(
        user.id,
        fileRecord.unit_id,
      );

      if (!isEnrolled) {
        throw new UnauthorizedException('Access denied');
      }

      // Get file metadata from R2
      let r2Metadata = null;
      try {
        let key: string;
        if (fileRecord.public_id) {
          key = fileRecord.public_id;
        } else {
          try {
            key = this.r2Service.extractKeyFromUrl(fileRecord.file_url);
          } catch (error) {
            this.logger.warn('Failed to extract key from file URL', error);
            throw error; // Re-throw to be caught by outer try-catch
          }
        }
        r2Metadata = await this.r2Service.getFileMetadata(key);
      } catch (error) {
        this.logger.warn('Failed to get R2 metadata', error);
      }

      return {
        success: true,
        file: {
          id: fileRecord.id,
          title: fileRecord.title,
          description: fileRecord.description,
          fileUrl: fileRecord.file_url,
          fileType: fileRecord.file_type,
          fileSize: fileRecord.file_size || r2Metadata?.ContentLength,
          category: fileRecord.category,
          tags: fileRecord.tags,
          processingStatus: fileRecord.processing_status,
          createdAt: fileRecord.created_at,
          updatedAt: fileRecord.updated_at,
          uploader: {
            id: fileRecord.uploader_id,
            fullName: fileRecord.users?.full_name || 'Unknown',
          },
          unit: {
            id: fileRecord.unit_id,
            name: fileRecord.units?.name,
          },
          r2Metadata: {
            lastModified: r2Metadata?.LastModified,
            etag: r2Metadata?.ETag,
            contentType: r2Metadata?.ContentType,
          },
        },
      };
    } catch (error) {
      this.logger.error('Failed to get file info', error);
      throw new InternalServerErrorException(
        `Failed to get file info: ${error.message}`,
      );
    }
  }

  /**
   * Update file metadata
   */
  @Post('file/:fileId/update')
  async updateFile(@Req() request: Request, @Param('fileId') fileId: string, @Body() body: UpdateFileDto) {
    try {
      // Verify user authorization
      const authHeader = this.extractAuthHeader(request);
      const user = await this.supabaseService.getCurrentUser(authHeader);
      
      if (!user) {
        throw new UnauthorizedException('User not authenticated');
      }

      // Get file record
      const fileRecord = await this.supabaseService.getFileRecord(fileId);
      
      if (!fileRecord) {
        throw new BadRequestException('File not found');
      }

      // Check if user can edit this file
      const canEdit = await this.supabaseService.canUserEditFile(user.id, fileId);
      
      if (!canEdit) {
        throw new UnauthorizedException('Insufficient permissions to edit file');
      }

      // Update file record
      const updatedFile = await this.supabaseService.updateFileRecord(fileId, body);

      this.logger.log(`File updated: ${fileId}`);

      return {
        success: true,
        file: updatedFile,
      };
    } catch (error) {
      this.logger.error('Failed to update file', error);
      throw new InternalServerErrorException(
        `Failed to update file: ${error.message}`,
      );
    }
  }

  /**
   * Delete file
   */
  @Delete('file/:fileId')
  async deleteFile(@Req() request: Request, @Param('fileId') fileId: string) {
    try {
      // Verify user authorization
      const authHeader = this.extractAuthHeader(request);
      const user = await this.supabaseService.getCurrentUser(authHeader);
      
      if (!user) {
        throw new UnauthorizedException('User not authenticated');
      }

      // Get file record
      const fileRecord = await this.supabaseService.getFileRecord(fileId);
      
      if (!fileRecord) {
        throw new BadRequestException('File not found');
      }

      // Check if user can delete this file
      const canDelete = await this.supabaseService.canUserDeleteFile(user.id, fileId);
      
      if (!canDelete) {
        throw new UnauthorizedException('Insufficient permissions to delete file');
      }

      // Delete from R2
      let key: string;
      if (fileRecord.public_id) {
        key = fileRecord.public_id;
      } else {
        try {
          key = this.r2Service.extractKeyFromUrl(fileRecord.file_url);
        } catch (error) {
          this.logger.error('Failed to extract key from file URL for deletion', error);
          throw new BadRequestException('Invalid file URL format');
        }
      }
      await this.r2Service.deleteFile(key);

      // Delete from database (cascades to embeddings)
      await this.supabaseService.deleteFileRecord(fileId);

      this.logger.log(`File deleted: ${fileId}`);

      return {
        success: true,
        message: 'File deleted successfully',
      };
    } catch (error) {
      this.logger.error('Failed to delete file', error);
      throw new InternalServerErrorException(
        `Failed to delete file: ${error.message}`,
      );
    }
  }

  /**
   * List unit files
   */
  @Get('unit/:unitId/files')
  async getUnitFiles(
    @Req() request: Request,
    @Param('unitId') unitId: string,
    @Query('page') page: number = 1,
    @Query('limit') limit: number = 20,
    @Query('category') category: string,
    @Query('search') search: string,
    @Query('sortBy') sortBy: string,
    @Query('sortOrder') sortOrder: 'asc' | 'desc' = 'desc',
  ) {
    try {
      // Verify user authorization
      const authHeader = this.extractAuthHeader(request);
      const user = await this.supabaseService.getCurrentUser(authHeader);
      
      if (!user) {
        throw new UnauthorizedException('User not authenticated');
      }

      // Check if user is enrolled in the unit
      const isEnrolled = await this.supabaseService.isUserEnrolledInUnit(user.id, unitId);

      if (!isEnrolled) {
        throw new UnauthorizedException('User not enrolled in this unit');
      }

      // Get files from database
      const result = await this.supabaseService.getUnitFiles(unitId, {
        page,
        limit,
        category,
        search,
        sortBy,
        sortOrder,
      });

      return {
        success: true,
        ...result,
      };
    } catch (error) {
      this.logger.error('Failed to get unit files', error);
      throw new InternalServerErrorException(
        `Failed to get unit files: ${error.message}`,
      );
    }
  }

  /**
   * Check R2 bucket access
   */
  @Get('health')
  async checkStorageHealth() {
    try {
      const isAccessible = await this.r2Service.checkBucketAccess();
      const bucketInfo = this.r2Service.getBucketInfo();

      return {
        success: true,
        accessible: isAccessible,
        bucket: bucketInfo,
      };
    } catch (error) {
      // Full R2/fetch detail stays in the log above — health responses are
      // consumed by UIs directly (200-status, so the exception filter never
      // sees them).
      this.logger.error('Storage health check failed', error);
      return {
        success: false,
        accessible: false,
        error: safePublicMessage(error, 'Storage is unavailable right now. Please try again later.', 'storage-health'),
      };
    }
  }

  private extractAuthHeader(@Req() request: Request): string {
    // Return the full Authorization header (e.g. "Bearer eyJ...")
    // getCurrentUser() in SupabaseService handles prefix stripping
    return (request.headers.authorization as string) || '';
  }

  private getFileTypeFromContentType(contentType: string): string {
    if (contentType.startsWith('image/')) return 'IMAGE';
    if (contentType.startsWith('video/')) return 'VIDEO';
    if (contentType.startsWith('audio/')) return 'AUDIO';
    if (contentType.includes('pdf')) return 'PDF';
    if (contentType.includes('document') || contentType.includes('word')) return 'DOCUMENT';
    if (contentType.includes('presentation') || contentType.includes('powerpoint')) return 'PRESENTATION';
    if (contentType.includes('spreadsheet') || contentType.includes('excel')) return 'SPREADSHEET';
    if (contentType.includes('text')) return 'TEXT';
    return 'OTHER';
  }
}
