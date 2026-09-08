import { r2FileUploadService } from './r2-file-upload';

export type UploadOptions = {
  unitId: string;
  uploaderId?: string;
  fileName: string;
  contentType?: string;
  description?: string;
  category?: string;
  tags?: string[];
};

type UnitFilesOptions = {
  page?: number;
  limit?: number;
  category?: string;
  search?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
};

class UnifiedFileUploadService {
  private useR2 = true;

  getStorageMode(): 'r2' | 'current' {
    return this.useR2 ? 'r2' : 'current';
  }

  enableR2Storage(): void {
    this.useR2 = true;
  }

  disableR2Storage(): void {
    // R2 is the only supported backend in the current production setup.
    this.useR2 = true;
  }

  async uploadFile(file: File | Blob | string, options: UploadOptions) {
    const result = await r2FileUploadService.uploadFile(file, {
      unitId: options.unitId,
      fileName: options.fileName,
      contentType: options.contentType || 'application/octet-stream',
      description: options.description,
      category: options.category as any,
      tags: options.tags,
    });

    return {
      ...result,
      secureUrl: result.publicUrl || result.fileUrl,
    };
  }

  async getUnitFiles(
    unitId: string,
    _userIdOrOptions?: string | UnitFilesOptions,
    legacyOptions?: UnitFilesOptions,
  ) {
    const options = typeof _userIdOrOptions === 'object'
      ? _userIdOrOptions
      : legacyOptions;

    return r2FileUploadService.getUnitFiles(unitId, options);
  }

  async checkStorageHealth() {
    return r2FileUploadService.checkStorageHealth();
  }
}

export const unifiedFileUploadService = new UnifiedFileUploadService();
