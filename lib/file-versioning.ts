import { supabase } from './supabase-client';

interface FileVersion {
  id: string;
  fileId: string;
  version: string;
  title: string;
  description?: string;
  cloudinaryPublicId: string;
  cloudinaryUrl: string;
  fileSize: number;
  fileType: string;
  uploadedBy: string;
  uploadedAt: Date;
  isLatest: boolean;
  changeLog: string;
  tags: string[];
  metadata: Record<string, any>;
}

interface VersionComparison {
  version1: FileVersion;
  version2: FileVersion;
  changes: {
    titleChanged: boolean;
    descriptionChanged: boolean;
    fileSizeChanged: boolean;
    fileTypeChanged: boolean;
    metadataChanges: Record<string, { old: any; new: any }>;
  };
}

export class FileVersioningService {
  /**
   * Create a new version of an existing file
   */
  async createNewVersion(
    fileId: string,
    newCloudinaryPublicId: string,
    newCloudinaryUrl: string,
    changeLog: string,
    metadata: Record<string, any> = {},
    uploadedBy: string
  ): Promise<FileVersion> {
    try {
      // Get current file details
      const { data: currentFile, error: fileError } = await supabase
        .from('files')
        .select('*')
        .eq('id', fileId)
        .single();

      if (fileError || !currentFile) {
        throw new Error('File not found');
      }

      // Get latest version number
      const { data: latestVersion, error: versionError } = await supabase
        .from('file_versions')
        .select('version')
        .eq('file_id', fileId)
        .eq('is_latest', true)
        .single();

      const nextVersion = this.getNextVersion(latestVersion?.version || 'v1');

      // Mark previous version as not latest
      if (latestVersion) {
        await supabase
          .from('file_versions')
          .update({ is_latest: false })
          .eq('file_id', fileId)
          .eq('is_latest', true);
      }

      // Create new version record
      const { data: newVersion, error: createError } = await supabase
        .from('file_versions')
        .insert({
          file_id: fileId,
          version: nextVersion,
          title: currentFile.title,
          description: currentFile.description,
          cloudinary_public_id: newCloudinaryPublicId,
          cloudinary_url: newCloudinaryUrl,
          file_size: currentFile.file_size,
          file_type: currentFile.file_type,
          uploaded_by: uploadedBy,
          is_latest: true,
          change_log: changeLog,
          tags: currentFile.tags || [],
          metadata: {
            ...currentFile.metadata,
            ...metadata
          }
        })
        .select()
        .single();

      if (createError || !newVersion) {
        throw new Error('Failed to create new version');
      }

      // Update main file record to point to new version
      await supabase
        .from('files')
        .update({
          file_url: newCloudinaryUrl,
          cloudinary_public_id: newCloudinaryPublicId,
          updated_at: new Date().toISOString()
        })
        .eq('id', fileId);

      return this.formatFileVersion(newVersion);
    } catch (error) {
      console.error('Error creating new version:', error);
      throw error;
    }
  }

  /**
   * Get all versions of a file
   */
  async getFileVersions(fileId: string): Promise<FileVersion[]> {
    try {
      const { data: versions, error } = await supabase
        .from('file_versions')
        .select('*')
        .eq('file_id', fileId)
        .order('uploaded_at', { ascending: false });

      if (error) {
        throw new Error('Failed to fetch file versions');
      }

      return versions?.map((v: any) => this.formatFileVersion(v)) || [];
    } catch (error) {
      console.error('Error fetching file versions:', error);
      throw error;
    }
  }

  /**
   * Get a specific version of a file
   */
  async getFileVersion(fileId: string, version: string): Promise<FileVersion | null> {
    try {
      const { data: versionData, error } = await supabase
        .from('file_versions')
        .select('*')
        .eq('file_id', fileId)
        .eq('version', version)
        .single();

      if (error || !versionData) {
        return null;
      }

      return this.formatFileVersion(versionData);
    } catch (error) {
      console.error('Error fetching file version:', error);
      throw error;
    }
  }

  /**
   * Compare two versions of a file
   */
  async compareVersions(fileId: string, version1: string, version2: string): Promise<VersionComparison> {
    try {
      const [v1Data, v2Data] = await Promise.all([
        this.getFileVersion(fileId, version1),
        this.getFileVersion(fileId, version2)
      ]);

      if (!v1Data || !v2Data) {
        throw new Error('One or both versions not found');
      }

      const changes = {
        titleChanged: v1Data.title !== v2Data.title,
        descriptionChanged: v1Data.description !== v2Data.description,
        fileSizeChanged: v1Data.fileSize !== v2Data.fileSize,
        fileTypeChanged: v1Data.fileType !== v2Data.fileType,
        metadataChanges: this.compareMetadata(v1Data.metadata, v2Data.metadata)
      };

      return {
        version1: v1Data,
        version2: v2Data,
        changes
      };
    } catch (error) {
      console.error('Error comparing versions:', error);
      throw error;
    }
  }

  /**
   * Revert file to a specific version
   */
  async revertToVersion(fileId: string, targetVersion: string, changeLog: string, uploadedBy: string): Promise<FileVersion> {
    try {
      // Get target version details
      const targetVersionData = await this.getFileVersion(fileId, targetVersion);
      
      if (!targetVersionData) {
        throw new Error('Target version not found');
      }

      // Create new version based on target version
      return await this.createNewVersion(
        fileId,
        targetVersionData.cloudinaryPublicId,
        targetVersionData.cloudinaryUrl,
        `Reverted to ${targetVersion}. ${changeLog}`,
        targetVersionData.metadata,
        uploadedBy
      );
    } catch (error) {
      console.error('Error reverting to version:', error);
      throw error;
    }
  }

  /**
   * Delete a version (only if not the latest version)
   */
  async deleteVersion(fileId: string, version: string): Promise<void> {
    try {
      // Check if it's the latest version
      const versionData = await this.getFileVersion(fileId, version);
      
      if (!versionData) {
        throw new Error('Version not found');
      }

      if (versionData.isLatest) {
        throw new Error('Cannot delete the latest version');
      }

      // Delete the version
      const { error } = await supabase
        .from('file_versions')
        .delete()
        .eq('file_id', fileId)
        .eq('version', version);

      if (error) {
        throw new Error('Failed to delete version');
      }
    } catch (error) {
      console.error('Error deleting version:', error);
      throw error;
    }
  }

  /**
   * Get version history summary
   */
  async getVersionHistory(fileId: string): Promise<{
    totalVersions: number;
    latestVersion: string;
    oldestVersion: string;
    totalSizeDifference: number;
    uploaders: Array<{ name: string; versions: number }>;
  }> {
    try {
      const versions = await this.getFileVersions(fileId);
      
      if (versions.length === 0) {
        return {
          totalVersions: 0,
          latestVersion: '',
          oldestVersion: '',
          totalSizeDifference: 0,
          uploaders: []
        };
      }

      const latest = versions[0];
      const oldest = versions[versions.length - 1];
      const sizeDiff = latest.fileSize - oldest.fileSize;

      // Count versions by uploader
      const uploaderCounts = versions.reduce((acc, version) => {
        const uploader = version.uploadedBy;
        acc[uploader] = (acc[uploader] || 0) + 1;
        return acc;
      }, {} as Record<string, number>);

      const uploaders = Object.entries(uploaderCounts).map(([name, versions]) => ({
        name,
        versions
      }));

      return {
        totalVersions: versions.length,
        latestVersion: latest.version,
        oldestVersion: oldest.version,
        totalSizeDifference: sizeDiff,
        uploaders
      };
    } catch (error) {
      console.error('Error getting version history:', error);
      throw error;
    }
  }

  /**
   * Check if user has access to a file version
   */
  async canAccessVersion(userId: string, fileId: string, version?: string): Promise<boolean> {
    try {
      // Check if user has access to the file
      const { data: fileAccess, error: accessError } = await supabase
        .from('files')
        .select('unit_id')
        .eq('id', fileId)
        .single();

      if (accessError || !fileAccess) {
        return false;
      }

      // Check unit enrollment
      const { data: enrollment } = await supabase
        .from('unit_enrollments')
        .select('id')
        .eq('user_id', userId)
        .eq('unit_id', fileAccess.unit_id)
        .single();

      return !!enrollment;
    } catch (error) {
      console.error('Error checking version access:', error);
      return false;
    }
  }

  /**
   * Get next version number
   */
  private getNextVersion(currentVersion: string): string {
    const match = currentVersion.match(/v(\d+)/);
    if (match) {
      const versionNum = parseInt(match[1]) + 1;
      return `v${versionNum}`;
    }
    return 'v2';
  }

  /**
   * Compare metadata objects
   */
  private compareMetadata(meta1: Record<string, any>, meta2: Record<string, any>): Record<string, { old: any; new: any }> {
    const changes: Record<string, { old: any; new: any }> = {};
    const allKeys = new Set([...Object.keys(meta1), ...Object.keys(meta2)]);

    for (const key of allKeys) {
      const oldValue = meta1[key];
      const newValue = meta2[key];

      if (oldValue !== newValue) {
        changes[key] = { old: oldValue, new: newValue };
      }
    }

    return changes;
  }

  /**
   * Format version data
   */
  private formatFileVersion(data: any): FileVersion {
    return {
      id: data.id,
      fileId: data.file_id,
      version: data.version,
      title: data.title,
      description: data.description,
      cloudinaryPublicId: data.cloudinary_public_id,
      cloudinaryUrl: data.cloudinary_url,
      fileSize: data.file_size,
      fileType: data.file_type,
      uploadedBy: data.uploaded_by,
      uploadedAt: new Date(data.uploaded_at),
      isLatest: data.is_latest,
      changeLog: data.change_log,
      tags: data.tags || [],
      metadata: data.metadata || {}
    };
  }

  /**
   * Get outdated files warning
   */
  async getOutdatedFilesWarning(unitId: string, daysThreshold: number = 30): Promise<{
    fileId: string;
    title: string;
    latestVersion: string;
    lastUpdated: Date;
    daysSinceUpdate: number;
    warningLevel: 'low' | 'medium' | 'high';
  }[]> {
    try {
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - daysThreshold);

      const { data: files, error } = await supabase
        .from('files')
        .select(`
          id,
          title,
          updated_at,
          file_versions!inner(
            version,
            uploaded_at,
            is_latest
          )
        `)
        .eq('unit_id', unitId)
        .lte('updated_at', cutoffDate.toISOString())
        .order('updated_at', { ascending: true });

      if (error) {
        throw new Error('Failed to fetch outdated files');
      }

      return files?.map((file: any) => {
        const daysSinceUpdate = Math.floor(
          (new Date().getTime() - new Date(file.updated_at).getTime()) / (1000 * 60 * 60 * 24)
        );

        let warningLevel: 'low' | 'medium' | 'high' = 'low';
        if (daysSinceUpdate > 90) warningLevel = 'high';
        else if (daysSinceUpdate > 60) warningLevel = 'medium';

        const latestVersion = file.file_versions
          .filter((v: any) => v.is_latest)
          .map((v: any) => v.version)[0] || 'v1';

        return {
          fileId: file.id,
          title: file.title,
          latestVersion,
          lastUpdated: new Date(file.updated_at),
          daysSinceUpdate,
          warningLevel
        };
      }) || [];
    } catch (error) {
      console.error('Error getting outdated files warning:', error);
      throw error;
    }
  }
}

export const fileVersioningService = new FileVersioningService();
