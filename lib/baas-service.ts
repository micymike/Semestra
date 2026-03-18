// Complete BaaS Service - Supabase + Cloudflare R2 Integration
// No backend required - everything works from React Native

import { supabase, SupabaseHelper } from './supabase-client'

interface FileUploadOptions {
  unitId: string
  fileName: string
  fileType: string
  category?: string
  metadata?: Record<string, any>
}

interface UploadResult {
  fileId: string
  fileUrl: string
  publicId: string
  processingStatus: 'pending' | 'processing' | 'completed' | 'failed'
}

export class BaasService {
  /**
   * Upload file directly to Cloudflare R2 and create database record
   * Supports PDF, DOCX, PPTX, TXT via DocumentPicker
   */
  static async uploadFile(
    pickerResult: any,
    options: { unitId: string, category?: string, metadata?: Record<string, any> }
  ): Promise<UploadResult> {
    try {
      console.log('Starting file upload process...')
      const user = await SupabaseHelper.getCurrentUser()
      if (!user) throw new Error('User not authenticated')

      const { uri, name, size, mimeType } = pickerResult
      if (!uri || !name) {
        throw new Error('Invalid file data: missing uri or name')
      }
      
      console.log('File details:', { name, size, mimeType, unitId: options.unitId })
      
      const fileExt = name.split('.').pop()?.toLowerCase() || ''
      const fileName = name

      // 1. Generate R2 signed upload parameters
      let uploadParams = await this.generateR2UploadParams({
        unitId: options.unitId,
        fileName,
        fileType: mimeType || 'application/octet-stream',
        category: options.category,
        metadata: options.metadata
      })

      // Ensure we have an object (sometimes functions might return a raw string)
      if (typeof uploadParams === 'string') {
        try {
          uploadParams = JSON.parse(uploadParams)
        } catch (e) {
          console.error('Failed to parse upload params string:', uploadParams)
          throw new Error('Invalid response format from server')
        }
      }

      if (!uploadParams || typeof uploadParams !== 'object') {
        console.error('Invalid upload parameters received:', uploadParams)
        throw new Error('Failed to generate valid upload parameters')
      }

      console.log('Upload parameters ready for:', fileName)

      // 2. Upload file directly to S3 / Cloudflare R2 via Presigned URL
      console.log('Initiating R2 upload...')

      const localFileResp = await fetch(uri)
      if (!localFileResp.ok) {
        throw new Error(`Failed to read local file: ${localFileResp.status}`)
      }
      
      const blob = await localFileResp.blob()
      console.log('File blob size:', blob.size, 'bytes')

      const response = await fetch(uploadParams.uploadUrl, {
        method: 'PUT',
        body: blob,
        headers: {
          'Content-Type': mimeType || 'application/octet-stream',
        },
      })

      if (!response.ok) {
        const errorText = await response.text()
        console.error('R2 API Error:', response.status, errorText)
        throw new Error(`R2 upload failed: ${response.status} - ${errorText || 'Unknown error'}`)
      }

      console.log('R2 upload successful:', uploadParams.publicId)

      // 3. Create database record
      console.log('Creating database record...')
      // Get course_id for unitId
      const { data: unitData } = await supabase
        .from('units')
        .select('course_id')
        .eq('id', options.unitId)
        .single()

      if (!unitData) throw new Error('Unit course info not found')

      const { data: fileRecord, error: fileError } = await supabase
        .from('files')
        .insert({
          id: `file_${Date.now()}`,
          unit_id: options.unitId,
          course_id: unitData.course_id,
          uploader_id: user.id,
          title: fileName,
          file_url: uploadParams.secureUrl,
          file_type: fileExt.toUpperCase(),
          file_size: size || blob.size || 0,
          category: options.category || this.determineFileCategory(fileName, []),
          public_id: uploadParams.publicId,
          processing_status: 'pending',
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .select()
        .single()

      if (fileError) throw fileError

      console.log('File record created successfully:', fileRecord.id)

      return {
        fileId: fileRecord.id,
        fileUrl: uploadParams.secureUrl,
        publicId: uploadParams.publicId,
        processingStatus: 'pending'
      }
    } catch (error) {
      console.error('BaaS file upload error:', error)
      throw error
    }
  }

  /**
   * Generate signed upload parameters for Cloudflare R2
   */
  private static async generateR2UploadParams(options: FileUploadOptions) {
    // Get current session to include JWT token
    const { data: { session } } = await supabase.auth.getSession()
    
    if (!session?.access_token) {
      throw new Error('No authentication token available')
    }

    // Call Supabase Edge Function to generate signed params with JWT
    const { data, error } = await supabase.functions.invoke('generate-upload-params', {
      headers: {
        Authorization: `Bearer ${session.access_token}`
      },
      body: {
        unitId: options.unitId,
        fileName: options.fileName,
        fileType: options.fileType,
        category: options.category,
        metadata: options.metadata
      }
    })

    if (error) {
      console.error('Edge Function Error:', {
        status: (error as any).status,
        message: error.message,
        details: (error as any).context ? await (error as any).context.text() : 'No details available'
      })
      throw error
    }
    return data
  }

  /**
   * Trigger processing via webhook (R2 does this automatically)
   */
  private static async triggerProcessing(fileId: string, unitId: string) {
    // This is handled automatically by R2 webhook
    // But we can add manual triggering if needed
    console.log(`Processing triggered for file ${fileId} in unit ${unitId}`)
  }

  /**
   * Get files for a unit with real-time updates
   */
  static async getUnitFiles(unitId: string, options: {
    page?: number
    pageSize?: number
    category?: string
    search?: string
  } = {}) {
    try {
      let query = supabase
        .from('files')
        .select(`
          *,
          uploader:users(id, full_name, email)
        `)
        .eq('unit_id', unitId)

      // Apply filters
      if (options.category) {
        query = query.eq('category', options.category)
      }

      if (options.search) {
        query = query.or(`title.ilike.%${options.search}%,description.ilike.%${options.search}%`)
      }

      // Apply pagination
      const page = options.page || 1
      const pageSize = options.pageSize || 20
      const from = (page - 1) * pageSize
      const to = from + pageSize - 1

      const { data, error, count } = await query
        .order('created_at', { ascending: false })
        .range(from, to)

      if (error) throw error

      return {
        files: data || [],
        total: count || 0,
        page,
        pageSize,
        totalPages: Math.ceil((count || 0) / pageSize)
      }
    } catch (error) {
      console.error('Get unit files error:', error)
      throw error
    }
  }

  /**
   * Subscribe to real-time file updates for a unit
   */
  static subscribeToFiles(unitId: string, callback: (payload: any) => void) {
    return supabase
      .channel(`files-${unitId}`)
      .on('postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'files',
          filter: `unit_id=eq.${unitId}`
        },
        callback
      )
      .subscribe()
  }

  /**
   * Search files using Supabase full-text search
   */
  static async searchFiles(query: string, options: {
    unitId?: string
    category?: string
    limit?: number
  } = {}) {
    try {
      const { data, error } = await supabase.rpc('search_files', {
        search_query: query,
        unit_id: options.unitId,
        category: options.category,
        limit_count: options.limit || 20
      })

      if (error) throw error
      return data || []
    } catch (error) {
      console.error('Search files error:', error)
      throw error
    }
  }

  /**
   * Get embedding processing status for a file
   */
  static async getFileProcessingStatus(fileId: string) {
    try {
      const { data, error } = await supabase
        .from('embedding_jobs')
        .select('*')
        .eq('file_id', fileId)
        .order('created_at', { ascending: false })
        .limit(1)
        .single()

      if (error && error.code !== 'PGRST116') throw error
      return data
    } catch (error) {
      console.error('Get processing status error:', error)
      return null
    }
  }

  /**
   * Delete file and all associated data
   */
  static async deleteFile(fileId: string) {
    try {
      const user = await SupabaseHelper.getCurrentUser()
      if (!user) throw new Error('User not authenticated')

      // Get file info
      const { data: file, error: fileError } = await supabase
        .from('files')
        .select('public_id, unit_id')
        .eq('id', fileId)
        .single()

      if (fileError || !file) throw new Error('File not found')

      // Check permissions
      const hasPermission = await SupabaseHelper.hasRole('admin') ||
        await this.canDeleteFile(fileId, user.id)

      if (!hasPermission) {
        throw new Error('Insufficient permissions to delete file')
      }

      // Delete from R2
      await this.deleteFromR2(file.public_id)

      // Delete from database (cascades to embeddings)
      const { error: deleteError } = await supabase
        .from('files')
        .delete()
        .eq('id', fileId)

      if (deleteError) throw deleteError

      return true
    } catch (error) {
      console.error('Delete file error:', error)
      throw error
    }
  }

  /**
   * Check if user can delete file
   */
  private static async canDeleteFile(fileId: string, userId: string): Promise<boolean> {
    const { data } = await supabase
      .from('files')
      .select('uploader_id')
      .eq('id', fileId)
      .single()

    return data?.uploader_id === userId
  }

  /**
   * Delete file from Cloudflare R2
   */
  private static async deleteFromR2(publicId: string) {
    const { data, error } = await supabase.functions.invoke('delete-r2-file', {
      headers: {
        Authorization: `Bearer ${(await supabase.auth.getSession()).data.session?.access_token}`
      },
      body: { publicId }
    })

    if (error) {
      console.warn('Failed to delete from R2:', error)
    }
  }

  /**
   * Get file statistics for a unit
   */
  static async getUnitFileStats(unitId: string) {
    try {
      const { data, error } = await supabase
        .from('files')
        .select('category, file_size, processing_status')
        .eq('unit_id', unitId)

      if (error) throw error

      const stats = {
        totalFiles: data?.length || 0,
        totalSize: data?.reduce((sum: number, file: any) => sum + (file.file_size || 0), 0) || 0,
        byCategory: {} as Record<string, number>,
        byStatus: {} as Record<string, number>
      }

      data?.forEach((file: any) => {
        stats.byCategory[file.category] = (stats.byCategory[file.category] || 0) + 1
        stats.byStatus[file.processing_status] = (stats.byStatus[file.processing_status] || 0) + 1
      })

      return stats
    } catch (error) {
      console.error('Get unit file stats error:', error)
      throw error
    }
  }

  /**
   * Helper function to determine file category
   */
  private static determineFileCategory(filename: string, tags: string[]): string {
    const name = filename.toLowerCase()
    const ext = name.split('.').pop() || ''

    // Image files
    if (['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'svg'].includes(ext)) {
      return 'REFERENCES'
    }

    if (name.includes('exam') || name.includes('test') || name.includes('cat')) {
      return 'CATS'
    }

    if (name.includes('assignment') || name.includes('homework') || name.includes('project')) {
      return 'ASSIGNMENTS'
    }

    if (name.includes('slide') || name.includes('ppt') || name.includes('presentation')) {
      return 'PAST_PAPERS'
    }

    return 'NOTES'
  }
}

// Export for easy usage
export default BaasService
