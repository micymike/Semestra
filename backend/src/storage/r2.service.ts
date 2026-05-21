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
    // Backblaze B2 Configuration
    const keyId = process.env.B2_KEY_ID;
    const applicationKey = process.env.B2_APPLICATION_KEY;
    this.bucketName = process.env.B2_BUCKET_NAME || 'semestra';
    const region = process.env.B2_REGION || 'us-east-005';
    const endpoint = process.env.B2_ENDPOINT || `https://s3.${region}.backblazeb2.com`;
    this.publicUrl = process.env.B2_PUBLIC_URL || `https://f005.backblazeb2.com/file`;

    if (!keyId || !applicationKey) {
      throw new Error('Backblaze B2 credentials not configured');
    }

    this.s3 = new S3Client({
      region,
      endpoint,
      credentials: {
        accessKeyId: keyId,
        secretAccessKey: applicationKey,
      },
      forcePathStyle: false, // B2 uses different path style than R2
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
        fileUrl: `${this.publicUrl}/${this.bucketName}/${key}`,
        publicUrl: `${this.publicUrl}/${this.bucketName}/${key}`,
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
        publicUrl: `${this.publicUrl}/${this.bucketName}/${key}`,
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
  ): Promise<string> {
    try {
      const command = new GetObjectCommand({
        Bucket: this.bucketName,
        Key: key,
      });

      return await getSignedUrl(this.s3, command, { expiresIn });
    } catch (error) {
      this.logger.error('Failed to generate download URL', error);
      throw new Error(`Failed to generate download URL: ${error.message}`);
    }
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
    // Extract key from B2 public URL format: https://f005.backblazeb2.com/file/bucket/key
    const urlParts = publicUrl.split('/');
    const domainIndex = urlParts.findIndex(part => part.includes('backblazeb2.com'));
    
    if (domainIndex !== -1 && urlParts.length > domainIndex + 2) {
      // Skip 'file' and bucket name, return the key
      return urlParts.slice(domainIndex + 3).join('/');
    }
    
    // Invalid URL format - throw error instead of returning malformed key
    throw new Error(`Invalid Backblaze B2 URL: ${publicUrl}`);
  }

  /**
   * Get bucket info
   */
  getBucketInfo(): { name: string; publicUrl: string; endpoint: string } {
    return {
      name: this.bucketName,
      publicUrl: this.publicUrl,
      endpoint: process.env.B2_ENDPOINT || 'https://s3.us-east-005.backblazeb2.com',
    };
  }
}
