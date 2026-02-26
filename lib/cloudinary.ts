// Cloudinary Configuration and Client Setup
import { v2 as cloudinary } from 'cloudinary';

interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
}

interface UploadPreset {
  name: string;
  folder: string;
  allowedFormats: string[];
  resourceType: string;
  ocr: boolean;
  categorization: string;
  autoTagging: number;
  moderation: boolean;
}

class CloudinaryClient {
  private config: CloudinaryConfig;

  constructor() {
    this.config = {
      cloudName: process.env.CLOUDINARY_CLOUD_NAME!,
      apiKey: process.env.CLOUDINARY_API_KEY!,
      apiSecret: process.env.CLOUDINARY_API_SECRET!,
    };

    cloudinary.config({
      cloud_name: this.config.cloudName,
      api_key: this.config.apiKey,
      api_secret: this.config.apiSecret,
      secure: true,
    });
  }

  // Generate signed upload URL for secure uploads
  generateSignedUploadUrl(
    preset: string,
    additionalParams: Record<string, any> = {}
  ): {
    signature: string;
    timestamp: number;
    apiKey: string;
    cloudName: string;
    uploadUrl: string;
    params: Record<string, any>;
  } {
    const timestamp = Math.round(Date.now() / 1000);
    
    const params = {
      timestamp,
      upload_preset: preset,
      ...additionalParams,
    };

    const signature = cloudinary.utils.api_sign_request(params, this.config.apiSecret);

    return {
      signature,
      timestamp,
      apiKey: this.config.apiKey,
      cloudName: this.config.cloudName,
      uploadUrl: `https://api.cloudinary.com/v1_1/${this.config.cloudName}/auto/upload`,
      params,
    };
  }

  // Create unit-specific upload preset
  async createUnitUploadPreset(unitId: string, unitName: string): Promise<string> {
    const presetName = `unit_${unitId.replace(/-/g, '_')}`;
    const folder = `semestra/units/${unitId}`;

    try {
      // Check if preset already exists
      const existingPresets = await cloudinary.api.upload_presets();
      const exists = existingPresets.presets.some((preset: any) => preset.name === presetName);

      if (!exists) {
        await cloudinary.api.create_upload_preset({
          name: presetName,
          folder,
          allowed_formats: ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'jpg', 'png', 'txt'],
          resource_type: 'auto',
          ocr: 'adv_ocr',
          categorization: 'google_tagging',
          auto_tagging: 0.8,
          moderation: 'aws_rek',
          context: {
            unitId,
            unitName,
            platform: 'semestra',
          },
          notification_url: `${process.env.API_BASE_URL}/api/webhooks/cloudinary`,
          return_delete_token: true,
        });
      }

      return presetName;
    } catch (error) {
      console.error('Failed to create upload preset:', error);
      throw new Error('Unable to create upload preset');
    }
  }

  // Upload file directly (server-side)
  async uploadFile(
    fileBuffer: Buffer,
    fileName: string,
    unitId: string,
    metadata: Record<string, any> = {}
  ): Promise<{
    secureUrl: string;
    publicId: string;
    resourceType: string;
    pages?: number;
    ocr?: string;
    metadata: any;
  }> {
    const presetName = await this.createUnitUploadPreset(unitId, metadata.unitName || 'Unknown Unit');

    try {
      const result = await new Promise((resolve: (value: any) => void, reject: (reason?: any) => void) => {
        cloudinary.uploader.upload_stream(
          {
            resource_type: 'auto',
            upload_preset: presetName,
            public_id: `${unitId}/${Date.now()}_${fileName}`,
            context: {
              unitId,
              fileName,
              uploaderId: metadata.uploaderId,
              platform: 'semestra',
              ...metadata,
            },
            ocr: 'adv_ocr',
            categorization: 'google_tagging',
            auto_tagging: 0.8,
          },
          (error: unknown, result: unknown) => {
            if (error) reject(error);
            else resolve(result as any);
          }
        ).end(fileBuffer);
      });

      return {
        secureUrl: result.secure_url,
        publicId: result.public_id,
        resourceType: result.resource_type,
        pages: result.pages,
        ocr: result.info?.ocr?.adv_ocr?.data?.[0]?.textBlocks?.map(
          (block: any) => block.text
        ).join('\n'),
        metadata: result.context || {},
      };
    } catch (error) {
      console.error('Cloudinary upload error:', error);
      throw new Error('Failed to upload file');
    }
  }

  // Extract OCR text from uploaded file
  async extractTextFromImage(publicId: string): Promise<string> {
    try {
      const result = await cloudinary.api.resource(publicId, {
        ocr: 'adv_ocr',
      });

      const textBlocks = result.info?.ocr?.adv_ocr?.data?.[0]?.textBlocks || [];
      return textBlocks.map((block: any) => block.text).join('\n');
    } catch (error) {
      console.error('OCR extraction error:', error);
      throw new Error('Failed to extract text from file');
    }
  }

  // Get file metadata
  async getFileInfo(publicId: string): Promise<{
    format: string;
    size: number;
    pages?: number;
    width?: number;
    height?: number;
    duration?: number;
    tags: string[];
    categories: string[];
  }> {
    try {
      const result = await cloudinary.api.resource(publicId, {
        colors: true,
        image_metadata: true,
        pages: true,
      });

      return {
        format: result.format,
        size: result.bytes,
        pages: result.pages,
        width: result.width,
        height: result.height,
        duration: result.duration,
        tags: result.tags || [],
        categories: result.info?.categorization?.google_tagging?.tags || [],
      };
    } catch (error) {
      console.error('Failed to get file info:', error);
      throw new Error('Unable to retrieve file information');
    }
  }

  // Delete file
  async deleteFile(publicId: string): Promise<void> {
    try {
      await cloudinary.uploader.destroy(publicId, {
        resource_type: 'auto',
      });
    } catch (error) {
      console.error('Failed to delete file:', error);
      throw new Error('Unable to delete file');
    }
  }

  // Generate optimized URL
  getOptimizedUrl(
    publicId: string,
    options: {
      format?: string;
      quality?: number;
      width?: number;
      height?: number;
      crop?: string;
      gravity?: string;
      page?: number;
    } = {}
  ): string {
    const transformations: string[] = [];

    if (options.format) transformations.push(`f_${options.format}`);
    if (options.quality) transformations.push(`q_${options.quality}`);
    if (options.width) transformations.push(`w_${options.width}`);
    if (options.height) transformations.push(`h_${options.height}`);
    if (options.crop) transformations.push(`c_${options.crop}`);
    if (options.gravity) transformations.push(`g_${options.gravity}`);
    if (options.page) transformations.push(`pg_${options.page}`);

    const transformationString = transformations.length > 0 ? transformations.join(',') : '';
    
    return cloudinary.url(publicId, {
      transformation: transformationString,
      secure: true,
    });
  }

  // Generate PDF preview URL (first page as image)
  generatePdfPreviewUrl(publicId: string, page: number = 1): string {
    return this.getOptimizedUrl(publicId, {
      format: 'jpg',
      quality: 80,
      width: 800,
      crop: 'limit',
      page,
    });
  }

  // Validate webhook signature
  validateWebhookSignature(
    body: string,
    signature: string,
    timestamp: string
  ): boolean {
    const expectedSignature = cloudinary.utils.api_sign_request(
      { body, timestamp },
      this.config.apiSecret
    );

    return signature === expectedSignature;
  }

  // Get client instance for direct usage
  getClient() {
    return cloudinary;
  }
}

// Singleton instance
export const cloudinaryClient = new CloudinaryClient();

// Export types
export type { CloudinaryConfig, UploadPreset };

