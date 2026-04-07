import { createClient } from '@supabase/supabase-js';
import { supabase, SupabaseHelper } from "./supabase-client";
import { getVisibleFilesForUnit } from './visibility.utils';

// Create service role client only for file operations (bypasses RLS)
const fileServiceRoleClient = createClient(
  process.env.EXPO_PUBLIC_SUPABASE_URL!,
  process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY!
);

if (!process.env.EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY) {
  console.error('❌ EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY is required for file operations');
  throw new Error('EXPO_PUBLIC_FILE_SERVICE_ROLE_KEY environment variable is required');
}

interface UploadResult {
  fileId: string;
  fileUrl: string;
  publicId: string;
  processingStatus: "pending" | "processing" | "completed" | "failed";
}

export class BaasService {
  static async uploadFile(
    pickerResult: {
      uri: string;
      name: string;
      size?: number;
      mimeType?: string;
    },
    options: {
      unitId: string;
      category?: string;
      metadata?: Record<string, any>;
      onProgress?: (progress: number) => void;
    },
  ): Promise<UploadResult> {
    try {
      console.log("[BaasService] uploadFile called with:", { pickerResult, options });
      console.log("Starting file upload process...");

      const user = await SupabaseHelper.getCurrentUser();
      console.log("[BaasService] Current user:", user?.id);
      if (!user) throw new Error("User not authenticated");

      const isClassRep = await SupabaseHelper.hasRole("class_rep");
      const isLecturer = await SupabaseHelper.hasRole("lecturer");
      if (!isClassRep && !isLecturer) {
        throw new Error(
          "Only class representatives or lecturers can upload files",
        );
      }

      const { uri, name, size, mimeType } = pickerResult;
      if (!uri || !name) {
        throw new Error("Invalid picker result: missing uri or name");
      }

      console.log("File details:", {
        name,
        size,
        mimeType,
        unitId: options.unitId,
      });

      console.log("[BaasService] Reading file from:", uri);
      
      // Convert URI to blob for Supabase Storage upload
      const response = await fetch(uri);
      const blob = await response.blob();
      console.log("[BaasService] File converted to blob, size:", blob.size);

      const storagePath = `units/${options.unitId}/${Date.now()}_${name}`;
      console.log("[BaasService] Uploading to Supabase Storage:", storagePath);

      const { data, error } = await supabase.storage
        .from('files')
        .upload(storagePath, blob, {
          contentType: mimeType || 'application/octet-stream',
          upsert: false,
        });

      if (error) {
        console.error("[BaasService] Storage upload error:", error);
        throw error;
      }

      console.log("[BaasService] Storage upload successful:", data);

      const { data: { publicUrl } } = supabase.storage
        .from('files')
        .getPublicUrl(storagePath);

      console.log("[BaasService] Public URL:", publicUrl);

      const { data: fileRecord, error: dbError } = await supabase
        .from('files')
        .insert({
          id: `file_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`, // Generate text ID
          unit_id: options.unitId,
          uploader_id: user.id,
          title: name,
          description: options.metadata?.description || '',
          file_url: publicUrl,
          file_type: name.split('.').pop()?.toUpperCase() || 'PDF',
          file_size: size || 0,
          category: options.category || 'NOTES',
          tags: options.metadata?.tags || [],
          public_id: storagePath,
          processing_status: 'completed',
          is_starred: false,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .select()
        .single();

      if (dbError) {
        console.error("[BaasService] Database error:", dbError);
        throw dbError;
      }

      console.log("[BaasService] Upload successful:", fileRecord.id);

      // Trigger embedding processing asynchronously (fire and forget)
      fetch(
        `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/process-embeddings`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY}`,
            apikey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
          },
          body: JSON.stringify({
            fileId: fileRecord.id,
            fileName: name,
            fileUrl: publicUrl,
            unitId: options.unitId,
            text: options.metadata?.description || "",
          }),
        },
      ).then(() => {
        console.log("[BaasService] Background embedding triggered for:", fileRecord.id);
      }).catch((embedError) => {
        console.error("[BaasService] Embedding trigger failed:", embedError);
      });

      return {
        fileId: fileRecord.id,
        fileUrl: publicUrl,
        publicId: storagePath,
        processingStatus: 'completed',
      };
    } catch (error) {
      console.error("BaaS file upload error:", error);
      throw error;
    }
  }

  static async getUnitFiles(
    unitId: string,
    options: {
      page?: number;
      pageSize?: number;
      category?: string;
      search?: string;
    } = {},
  ) {
    try {
      console.log('[BaasService] 📡 Fetching unit files for:', unitId);
      console.log('[BaasService] 📋 Options:', options);
      
      console.log('[BaasService] 🔐 Using service role client for files (bypasses RLS)');

      let query = fileServiceRoleClient
        .from('files')
        .select('*, uploader:users(id, full_name, email)', { count: 'exact' })
        .eq('unit_id', unitId);

      if (options.category) {
        console.log('[BaasService] 🏷️ Adding category filter:', options.category);
        query = query.eq('category', options.category);
      }

      if (options.search) {
        console.log('[BaasService] 🔍 Adding search filter:', options.search);
        query = query.or(`title.ilike.%${options.search}%,description.ilike.%${options.search}%`);
      }

      const pageNum = options.page || 1;
      const pageSizeNum = options.pageSize || 20;
      const from = (pageNum - 1) * pageSizeNum;
      const to = from + pageSizeNum - 1;

      console.log('[BaasService] 📄 Query range:', { from, to, pageSize: pageSizeNum });

      const { data, error, count } = await query
        .order('created_at', { ascending: false })
        .range(from, to);

      if (error) {
        console.error('[BaasService] ❌ Query error:', error);
        throw error;
      }

      console.log(`[BaasService] ✅ Fetched ${data?.length || 0} files, total: ${count}`);
      
      if (data && data.length > 0) {
        console.log('[BaasService] 📋 First file sample:', {
          id: data[0].id,
          title: data[0].title,
          file_url: data[0].file_url,
          category: data[0].category,
          uploader: data[0].uploader?.full_name
        });
      }

      return {
        files: data || [],
        total: count || 0,
        page: pageNum,
        pageSize: pageSizeNum,
        totalPages: Math.ceil((count || 0) / pageSizeNum),
      };
    } catch (error) {
      console.error('[BaasService] Error in getUnitFiles:', error);
      throw error;
    }
  }

  static async getVisibleUnitFiles(
    userId: string,
    unitId: string,
    options: {
      page?: number;
      pageSize?: number;
      category?: string;
      search?: string;
    } = {},
  ) {
    try {
      console.log('[BaasService] 📡 Fetching visible unit files for:', { userId, unitId });
      console.log('[BaasService] 📋 Options:', options);

      // Get visibility-filtered files first
      let files = await getVisibleFilesForUnit(userId, unitId);
      
      // Apply client-side filters
      if (options.category) {
        console.log('[BaasService] 🏷️ Applying category filter:', options.category);
        files = files.filter(file => file.category === options.category);
      }

      if (options.search) {
        console.log('[BaasService] 🔍 Applying search filter:', options.search);
        const searchLower = options.search.toLowerCase();
        files = files.filter(file => 
          file.title.toLowerCase().includes(searchLower) ||
          (file.description && file.description.toLowerCase().includes(searchLower))
        );
      }

      // Apply pagination
      const pageNum = options.page || 1;
      const pageSizeNum = options.pageSize || 20;
      const from = (pageNum - 1) * pageSizeNum;
      const to = from + pageSizeNum;
      const paginatedFiles = files.slice(from, to);

      console.log(`[BaasService] ✅ Fetched ${paginatedFiles.length} visible files, total: ${files.length}`);
      
      return {
        files: paginatedFiles,
        total: files.length,
        page: pageNum,
        pageSize: pageSizeNum,
        totalPages: Math.ceil(files.length / pageSizeNum),
      };
    } catch (error) {
      console.error('[BaasService] Error in getVisibleUnitFiles:', error);
      throw error;
    }
  }

  static subscribeToFiles(unitId: string, callback: (payload: any) => void) {
    return supabase
      .channel(`files-${unitId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "files",
          filter: `unit_id=eq.${unitId}`,
        },
        callback,
      )
      .subscribe();
  }

  static async searchFiles(
    query: string,
    options: {
      unitId?: string;
      category?: string;
      limit?: number;
    } = {},
  ) {
    try {
      const { data, error } = await supabase.rpc("search_files", {
        search_query: query,
        unit_id: options.unitId ?? null,
        category: options.category ?? null,
        limit_count: options.limit ?? 20,
      });

      if (error) throw error;
      return data ?? [];
    } catch (error) {
      console.error("searchFiles error:", error);
      throw error;
    }
  }

  static async getFileProcessingStatus(fileId: string) {
    try {
      const { data, error } = await supabase
        .from("embedding_jobs")
        .select("*")
        .eq("file_id", fileId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) throw error;
      return data;
    } catch (error) {
      console.error("getFileProcessingStatus error:", error);
      return null;
    }
  }

  static async deleteFile(fileId: string): Promise<boolean> {
    try {
      const user = await SupabaseHelper.getCurrentUser();
      if (!user) throw new Error("User not authenticated");

      const { data: file, error: fetchError } = await supabase
        .from('files')
        .select('public_id, uploader_id')
        .eq('id', fileId)
        .maybeSingle();

      if (fetchError || !file) {
        console.log(`File not found: ${fileId}`);
        throw new Error('File not found');
      }

      if (file.uploader_id !== user.id) {
        console.log(`Not authorized to delete file`);
        throw new Error('Not authorized to delete this file');
      }

      await supabase.storage
        .from('files')
        .remove([file.public_id]);

      const { error: deleteError } = await supabase
        .from('files')
        .delete()
        .eq('id', fileId);

      if (deleteError) {
        console.error(`Database delete error:`, deleteError);
        throw deleteError;
      }

      console.log(`File deleted successfully`);
      return true;
    } catch (error) {
      console.error('deleteFile error:', error);
      throw error;
    }
  }

  static async getUnitFileStats(unitId: string) {
    try {
      const { data, error } = await supabase
        .from("files")
        .select("category, file_size, processing_status")
        .eq("unit_id", unitId);

      if (error) throw error;

      const stats = {
        totalFiles: data?.length ?? 0,
        totalSize:
          data?.reduce((sum: number, f: any) => sum + (f.file_size ?? 0), 0) ??
          0,
        byCategory: {} as Record<string, number>,
        byStatus: {} as Record<string, number>,
      };

      data?.forEach((file: any) => {
        stats.byCategory[file.category] =
          (stats.byCategory[file.category] ?? 0) + 1;
        stats.byStatus[file.processing_status] =
          (stats.byStatus[file.processing_status] ?? 0) + 1;
      });

      return stats;
    } catch (error) {
      console.error("getUnitFileStats error:", error);
      throw error;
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

export default BaasService;
