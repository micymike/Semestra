import { Injectable, Logger } from '@nestjs/common';
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, HeadObjectCommand, ListObjectsV2Command, HeadBucketCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export interface R2UploadResult {
  fileId: string;
  fileUrl: string;
  publicUrl: string;
  key: string;
  etag?: string;
}

export interface R2UploadOptions {
  unitId: string;
  fileName: string;
  contentType: string;
  metadata?: Record<string, string>;
}

@Injectable()
export class R2Service {
  private readonly s3: S3Client;
  private readonly logger = new Logger(R2Service.name);
  private readonly bucketName: string;
  private readonly publicUrl: string;

  constructor() {
    // Cloudflare R2 Configuration
    const keyId = process.env.EXPO_PUBLIC_R2_ACCESS_KEY_ID;
    const applicationKey = process.env.EXPO_PUBLIC_R2_SECRET_ACCESS_KEY;
    this.bucketName = process.env.EXPO_PUBLIC_R2_BUCKET_NAME || 'learninghub';
    const accountId = process.env.EXPO_PUBLIC_R2_ACCOUNT_ID;
    this.publicUrl = process.env.EXPO_PUBLIC_R2_PUBLIC_URL || `https://pub-xxx.r2.dev`;

    if (!keyId || !applicationKey) {
      throw new Error('R2 credentials not configured');
    }

    const endpoint = `https://${accountId}.r2.cloudflarestorage.com`;

    this.s3 = new S3Client({
      region: 'auto',
      endpoint,
      credentials: {
        accessKeyId: keyId,
        secretAccessKey: applicationKey,
      },
      forcePathStyle: true, // R2 requires this
    });
  }

   /**
    * Upload file to R2 storage
    */
  async uploadFile(
    buffer: Buffer,
    options: R2UploadOptions,
  ): Promise<R2UploadResult> {
    try {
      const key = this.generateFileKey(options.unitId, options.fileName);
      
      const command = new PutObjectCommand({
        Bucket: this.bucketName,
        Key: key,
        Body: buffer,
        ContentType: options.contentType,
        ACL: 'public-read',
        Metadata: {
          // Spread filtered lowercased metadata first
          ...Object.fromEntries(
            Object.entries(options.metadata || {})
              .filter(([, v]) => v !== undefined)
              .map(([k, v]) => [k.toLowerCase(), v])
          ),
          // Explicit normalized keys take precedence
          unitid: options.unitId,  // B2 converts keys to lowercase
          originalname: options.fileName,
          uploadedat: new Date().toISOString(),
          uploaderid: options.metadata?.uploaderId || '',
          description: options.metadata?.description || '',
          category: options.metadata?.category || '',
          tags: options.metadata?.tags || '',
        },
      });

      const result = await this.s3.send(command);
      
      this.logger.log(`File uploaded successfully: ${key}`);

      return {
        fileId: this.generateFileId(options.unitId, options.fileName),
        fileUrl: `${this.publicUrl}/${key}`,
        publicUrl: `${this.publicUrl}/${key}`,
        key: key,
        etag: result.ETag,
      };
    } catch (error) {
      this.logger.error('Failed to upload file to R2', error);
      throw new Error(`R2 upload failed: ${error.message}`);
    }
  }

  /**
    * Generate presigned URL for direct upload
    */
  async generatePresignedUploadUrl(
    options: R2UploadOptions,
    expiresIn: number = 3600,
  ): Promise<{ uploadUrl: string; publicUrl: string; fileId: string; key: string }> {
    try {
      const key = this.generateFileKey(options.unitId, options.fileName);
      
      const command = new PutObjectCommand({
        Bucket: this.bucketName,
        Key: key,
        ContentType: options.contentType,
        ACL: 'public-read',
        Metadata: {
          // Spread filtered lowercased metadata first
          ...Object.fromEntries(
            Object.entries(options.metadata || {})
              .filter(([, v]) => v !== undefined)
              .map(([k, v]) => [k.toLowerCase(), v])
          ),
          // Explicit normalized keys take precedence
          unitid: options.unitId,  // B2 converts keys to lowercase
          originalname: options.fileName,
          uploadedat: new Date().toISOString(),
          uploaderid: options.metadata?.uploaderId || '',
          description: options.metadata?.description || '',
          category: options.metadata?.category || '',
          tags: options.metadata?.tags || '',
        },
      });

      const uploadUrl = await getSignedUrl(this.s3, command, { expiresIn });

      return {
        uploadUrl,
        publicUrl: `${this.publicUrl}/${key}`,
        fileId: this.generateFileId(options.unitId, options.fileName),
        key,
      };
    } catch (error) {
      this.logger.error('Failed to generate presigned URL', error);
      throw new Error(`Failed to generate presigned URL: ${error.message}`);
    }
  }

  /**
   * Generate presigned URL for download
   */
  async generatePresignedDownloadUrl(
    key: string,
    expiresIn: number = 3600,
    fileType?: string,
  ): Promise<string> {
    try {
      const mime = (fileType || '').split(';')[0].trim().toLowerCase();
      const isPdf = mime === 'application/pdf' || mime === 'pdf' || /\.pdf$/i.test(key);
      const command = new GetObjectCommand({
        Bucket: this.bucketName,
        Key: key,
        // Override legacy attachment/octet-stream metadata for PDFs so the
        // browser can display the signed URL inline instead of downloading it.
        ...(isPdf ? { ResponseContentDisposition: 'inline', ResponseContentType: 'application/pdf' } : {}),
      });

      return await getSignedUrl(this.s3, command, { expiresIn });
    } catch (error) {
      this.logger.error('Failed to generate download URL', error);
      throw new Error(`Failed to generate download URL: ${error.message}`);
    }
  }

  /** Stream an authorized object/range; never buffer the whole PDF in Node. */
  async getPreviewStream(key: string, range?: string, signal?: AbortSignal) {
    return this.s3.send(new GetObjectCommand({ Bucket: this.bucketName, Key: key, ...(range ? { Range: range } : {}) }), { abortSignal: signal });
  }

  /**
   * Delete file from R2
   */
  async deleteFile(key: string): Promise<void> {
    try {
      const command = new DeleteObjectCommand({
        Bucket: this.bucketName,
        Key: key,
      });

      await this.s3.send(command);

      this.logger.log(`File deleted successfully: ${key}`);
    } catch (error) {
      this.logger.error('Failed to delete file from R2', error);
      throw new Error(`Failed to delete file: ${error.message}`);
    }
  }

  /**
   * Get file metadata
   */
  async getFileMetadata(key: string): Promise<any> {
    try {
      const command = new HeadObjectCommand({
        Bucket: this.bucketName,
        Key: key,
      });

      return await this.s3.send(command);
    } catch (error) {
      this.logger.error('Failed to get file metadata', error);
      throw new Error(`Failed to get file metadata: ${error.message}`);
    }
  }

  /**
   * List files in a unit folder
   */
  async listUnitFiles(unitId: string, maxKeys: number = 100): Promise<any[]> {
    try {
      const prefix = `units/${unitId}/`;
      
      const command = new ListObjectsV2Command({
        Bucket: this.bucketName,
        Prefix: prefix,
        MaxKeys: maxKeys,
      });

      const result = await this.s3.send(command);

      return result.Contents || [];
    } catch (error) {
      this.logger.error('Failed to list unit files', error);
      throw new Error(`Failed to list files: ${error.message}`);
    }
  }

  /**
   * Check if bucket exists and is accessible
   */
  async checkBucketAccess(): Promise<boolean> {
    try {
      const command = new HeadBucketCommand({
        Bucket: this.bucketName,
      });

      await this.s3.send(command);
      return true;
    } catch (error) {
      this.logger.error('Bucket access check failed', error);
      return false;
    }
  }

  /**
   * Generate unique file key for R2 storage
   */
  private generateFileKey(unitId: string, fileName: string): string {
    const timestamp = Date.now();
    const sanitizedFileName = fileName.replace(/[^a-zA-Z0-9.-]/g, '_');
    return `units/${unitId}/${timestamp}_${sanitizedFileName}`;
  }

  /**
   * Generate unique file ID for database
   */
  private generateFileId(unitId: string, fileName: string): string {
    const timestamp = Date.now();
    const random = Math.random().toString(36).substr(2, 9);
    return `r2_${unitId}_${timestamp}_${random}`;
  }

  /**
   * Extract key from public URL
   */
  extractKeyFromUrl(publicUrl: string): string {
    try {
      const url = new URL(publicUrl);
      const key = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
      const bucketPrefix = `${this.bucketName}/`;
      return key.startsWith(bucketPrefix) ? key.slice(bucketPrefix.length) : key;
    } catch {
      throw new Error(`Invalid Cloudflare R2 URL: ${publicUrl}`);
    }
  }

  /**
   * Get bucket info
   */
  getBucketInfo(): { name: string; publicUrl: string; endpoint: string } {
    return {
      name: this.bucketName,
      publicUrl: this.publicUrl,
      endpoint: process.env.EXPO_PUBLIC_R2_ENDPOINT ||
        `https://${process.env.EXPO_PUBLIC_R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    };
  }
}
