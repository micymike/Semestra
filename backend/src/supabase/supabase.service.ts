import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient, AuthResponse } from '@supabase/supabase-js';
import { randomUUID, createHash } from 'crypto';
import { RedisService } from '../common/redis/redis.service';

export interface FileRecord {
  id: string;
  unit_id: string;
  course_id: string;
  uploader_id: string;
  title: string;
  description?: string;
  file_url: string;
  file_type: string;
  file_size?: number;
  category?: string;
  tags?: string[];
  public_id?: string;
  processing_status?: string;
  extracted_text?: string;
  is_starred?: boolean;
  created_at: string;
  updated_at: string;
  users?: {
    full_name: string;
  };
  units?: {
    name: string;
  };
}

interface CreateFileRecordData {
  id: string;
  unitId: string;
  uploaderId: string;
  title: string;
  description?: string;
  fileUrl: string;
  fileType: string;
  fileSize?: number;
  category?: string;
  tags?: string[];
  publicId?: string;
  processingStatus?: string;
}

interface UpdateFileRecordData {
  title?: string;
  description?: string;
  category?: string;
  tags?: string[];
}

interface GetUnitFilesOptions {
  page: number;
  limit: number;
  category?: string;
  search?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}

@Injectable()
export class SupabaseService {
  private readonly logger = new Logger(SupabaseService.name);
  private supabase: SupabaseClient;

  constructor(
    private configService: ConfigService,
    private readonly redis: RedisService,
  ) {
    const supabaseUrl = this.configService.get<string>('SUPABASE_URL');
    const supabaseKey = this.configService.get<string>('SUPABASE_SERVICE_ROLE_KEY');
    
    this.supabase = createClient(supabaseUrl, supabaseKey);
  }

  getClient(): SupabaseClient {
    return this.supabase;
  }

  /** Read as the caller, not service_role, so previews follow files SELECT RLS.
   * Community files can be course-linked without a unit/class enrollment. */
  async getReadableFileRecord(fileId: string, authHeader: string): Promise<FileRecord | null> {
    if (!/^Bearer [^\s]+$/.test(authHeader || '')) {
      throw new UnauthorizedException('Missing or invalid authorization header');
    }
    const client = createClient(
      this.configService.get<string>('SUPABASE_URL'),
      this.configService.get<string>('SUPABASE_ANON_KEY')
        || this.configService.get<string>('SUPABASE_SERVICE_ROLE_KEY'),
      {
        global: { headers: { Authorization: authHeader } },
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      },
    );
    const { data, error } = await client.from('files').select('*').eq('id', fileId).maybeSingle();
    if (error) throw error;
    return data;
  }

  /**
   * Get current user from auth token
   */
  async getCurrentUser(authHeader: string): Promise<any> {
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing or invalid authorization header');
    }

    try {
      const token = authHeader.replace('Bearer ', '');

      // Cache user lookup in Redis (5-min TTL) to avoid ~400ms Supabase round-trip per request
      const tokenHash = createHash('sha256').update(token).digest('hex').slice(0, 32);
      const cacheKey = `auth:user:${tokenHash}`;
      const cachedUser = await this.redis.get<any>(cacheKey);
      if (cachedUser) {
        return cachedUser;
      }

      const { data: { user }, error } = await this.supabase.auth.getUser(token);

      if (error || !user) {
        throw new UnauthorizedException('Invalid authentication token');
      }

      // Cache for 5 minutes
      await this.redis.set(cacheKey, user, 300);

      return user;
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      this.logger.error('Failed to get current user', error);
      throw new UnauthorizedException('Authentication failed');
    }
  }

  /**
   * Check if user can upload to unit
   * Class reps can upload to any unit, others must be enrolled in the class
   */
  async isUserEnrolledInUnit(userId: string, unitId: string): Promise<boolean> {
    try {
      // Get user's role
      const { data: userData, error: userError } = await this.supabase
        .from('users')
        .select('role')
        .eq('id', userId)
        .single();

      if (userError) {
        this.logger.error('User role check error:', userError);
        return false;
      }

      // Class reps can upload to any unit
      if (userData?.role === 'class_rep') {
        this.logger.log(`User ${userId} is class_rep - allowing upload to any unit ${unitId}`);
        return true;
      }

      // For other roles, check if enrolled in the class that contains the unit
      const { data: unit, error: unitError } = await this.supabase
        .from('units')
        .select('class_id')
        .eq('id', unitId)
        .single();

      if (unitError) {
        this.logger.error('Unit lookup error:', unitError);
        return false;
      }

      if (!unit) {
        this.logger.warn(`Unit ${unitId} not found`);
        return false;
      }

      // Check if user is enrolled in that class
      const { data: classEnrollment, error: classError } = await this.supabase
        .from('class_enrollments')
        .select('class_id, is_active')
        .eq('user_id', userId)
        .eq('class_id', unit.class_id)
        .eq('is_active', true)
        .single();

      if (classError) {
        this.logger.error('Class enrollment check error:', classError);
      }

      if (classEnrollment) {
        this.logger.log(`User ${userId} enrolled in class ${unit.class_id} for unit ${unitId}`);
        return true;
      }

      this.logger.warn(`User ${userId} not enrolled in class ${unit.class_id} for unit ${unitId}`);
      return false;
      
    } catch (error) {
      this.logger.error('Failed to check unit enrollment', error);
      return false;
    }
  }

  /**
   * Create file record in database
   */
  async createFileRecord(data: CreateFileRecordData): Promise<string> {
    try {
      const { error } = await this.supabase
        .from('files')
        .insert({
          id: data.id,
          unit_id: data.unitId,
          course_id: await this.getCourseIdForUnit(data.unitId),
          uploader_id: data.uploaderId,
          title: data.title,
          description: data.description,
          file_url: data.fileUrl,
          file_type: data.fileType,
          file_size: data.fileSize,
          category: data.category,
          tags: data.tags,
          public_id: data.publicId,
          processing_status: data.processingStatus || 'pending',
        });
      
      if (error) throw error;
      return data.id;
    } catch (error) {
      this.logger.error('Failed to create file record', error);
      throw error;
    }
  }

  /**
   * Get file record by ID
   */
  async getFileRecord(fileId: string): Promise<FileRecord | null> {
    try {
      const { data, error } = await this.supabase
        .from('files')
        .select('*')
        .eq('id', fileId)
        .single();
      
      if (error) {
        if (error.code === 'PGRST116') return null; // Not found
        throw error;
      }
      
      return data;
    } catch (error) {
      this.logger.error('Failed to get file record', error);
      throw error;
    }
  }

  /**
   * Get file record with unit and user info
   */
  async getFileRecordWithUnit(fileId: string): Promise<FileRecord | null> {
    try {
      const { data, error } = await this.supabase
        .from('files')
        .select(`
          *,
          users:uploader_id(full_name),
          units:unit_id(name)
        `)
        .eq('id', fileId)
        .single();
      
      if (error) {
        if (error.code === 'PGRST116') return null; // Not found
        throw error;
      }
      
      return data;
    } catch (error) {
      this.logger.error('Failed to get file record with unit', error);
      throw error;
    }
  }

  /**
   * Update file record
   */
  async updateFileRecord(fileId: string, updates: UpdateFileRecordData): Promise<FileRecord> {
    try {
      const { data, error } = await this.supabase
        .from('files')
        .update({
          title: updates.title,
          description: updates.description,
          category: updates.category,
          tags: updates.tags,
          updated_at: new Date().toISOString(),
        })
        .eq('id', fileId)
        .select()
        .single();
      
      if (error) throw error;
      return data;
    } catch (error) {
      this.logger.error('Failed to update file record', error);
      throw error;
    }
  }

  /**
   * Delete file record
   */
  async deleteFileRecord(fileId: string): Promise<void> {
    try {
      const { error } = await this.supabase
        .from('files')
        .delete()
        .eq('id', fileId);
      
      if (error) throw error;
    } catch (error) {
      this.logger.error('Failed to delete file record', error);
      throw error;
    }
  }

  /**
   * Get unit files with pagination and filtering
   */
  async getUnitFiles(
    unitId: string,
    options: GetUnitFilesOptions,
  ): Promise<{
    files: FileRecord[];
    total: number;
    page: number;
    totalPages: number;
  }> {
    try {
      const page = options.page || 1;
      const limit = Math.min(options.limit || 20, 50);
      const offset = (page - 1) * limit;

      let query = this.supabase
        .from('files')
        .select(`
          *,
          users:uploader_id(full_name),
          units:unit_id(name)
        `, { count: 'exact' })
        .eq('unit_id', unitId);

      // Apply filters
      if (options.category && options.category !== 'ALL') {
        query = query.eq('category', options.category);
      }

      if (options.search) {
        query = query.or(`title.ilike.%${options.search}%,description.ilike.%${options.search}%`);
      }

      // Apply sorting
      const sortField = options.sortBy || 'created_at';
      const sortOrder = options.sortOrder || 'desc';
      query = query.order(sortField, { ascending: sortOrder === 'asc' });

      // Apply pagination
      query = query.range(offset, offset + limit - 1);

      const { data, error, count } = await query;

      if (error) throw error;

      const total = count || 0;
      const totalPages = Math.ceil(total / limit);

      return {
        files: data || [],
        total,
        page,
        totalPages,
      };
    } catch (error) {
      this.logger.error('Failed to get unit files', error);
      throw error;
    }
  }

  /**
   * Check if user can edit file
   */
  async canUserEditFile(userId: string, fileId: string): Promise<boolean> {
    try {
      const file = await this.getFileRecord(fileId);
      if (!file) return false;

      if (file.uploader_id === userId) return true;

      // Check if user is class rep or lecturer for the unit
      const { data, error } = await this.supabase
        .from('unit_enrollments')
        .select('role')
        .eq('user_id', userId)
        .eq('unit_id', file.unit_id)
        .in('role', ['class_rep', 'lecturer'])
        .single();

      if (error && error.code !== 'PGRST116') throw error;

      return !!data;
    } catch (error) {
      this.logger.error('Failed to check edit permissions', error);
      return false;
    }
  }

  /**
   * Check if user can delete file
   */
  async canUserDeleteFile(userId: string, fileId: string): Promise<boolean> {
    // Same logic as edit for now
    return this.canUserEditFile(userId, fileId);
  }

  /**
   * Get course ID for a unit
   */
  private async getCourseIdForUnit(unitId: string): Promise<string> {
    try {
      const { data, error } = await this.supabase
        .from('units')
        .select('course_id')
        .eq('id', unitId)
        .single();

      if (error) throw error;
      return data.course_id;
    } catch (error) {
      this.logger.error('Failed to get course ID for unit', error);
      throw error;
    }
  }

  async insertEmbedding(data: {
    id: string;
    file_id: string;
    unit_id: string;
    chunk_text: string;
    chunk_index: number;
    embedding: number[];
    metadata?: any;
  }) {
    // Upsert: chunk id are deterministic (`emb_<fileId>_<chunkIndex>`), so a
    // retried job must overwrite instead of dying on a duplicate PK.
    const { error } = await this.supabase
      .from('document_embeddings')
      .upsert(
        {
          id: data.id,
          file_id: data.file_id,
          unit_id: data.unit_id,
          chunk_text: data.chunk_text,
          chunk_index: data.chunk_index,
          embedding: JSON.stringify(data.embedding),
        },
        { onConflict: 'id' },
      );

    if (error) throw error;
    return { success: true };
  }

  /**
   * Chunk indexes already embedded for a file — the resume checkpoint for
   * processEmbeddings. Paginates: PostgREST caps responses at 1000 rows, and
   * a many-pages unit easily exceeds that (truncating here is exactly how
   * partial files got stranded before).
   */
  async getEmbeddedChunkIndexes(fileId: string): Promise<number[]> {
    const indexes: number[] = [];
    const PAGE = 1000;
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await this.supabase
        .from('document_embeddings')
        .select('chunk_index')
        .eq('file_id', fileId)
        .order('chunk_index', { ascending: true })
        .range(offset, offset + PAGE - 1);
      if (error) throw new Error(`Failed to fetch embedded chunk indexes: ${error.message}`);
      const rows = (data ?? []) as { chunk_index: number }[];
      indexes.push(...rows.map((row) => row.chunk_index));
      if (rows.length < PAGE) break;
    }
    return indexes;
  }

  async updateFileProcessingStatus(fileId: string, status: string, extractedText?: string) {
    // Oct 10 fix: mirror to extraction_status too. The old version only wrote
    // processing_status, so 158 files sat as completed/pending forever even
    // with 36k+ chars extracted — dashboards + reindex looked broken.
    // Mapping: processing→processing, completed→completed, failed→failed,
    // skipped→skipped (images / unsupported types, never retry).
    const updateData: any = { processing_status: status, extraction_status: status };
    if (extractedText) {
      updateData.extracted_text = extractedText;
      updateData.extracted_char_count = extractedText.length;
      // Text present means extraction succeeded even if caller said processing.
      updateData.extraction_status = 'completed';
      if (status === 'processing') {
        // Still embedding — keep processing as-is, extraction is done.
      }
    }

    const { error } = await this.supabase
      .from('files')
      .update(updateData)
      .eq('id', fileId);
    
    if (error) throw error;
    return { success: true };
  }

  async createEmbeddingJob(data: {
    file_id: string;
    status: string;
    total_chunks: number;
    processed_chunks: number;
  }): Promise<string> {
    const id = randomUUID();
    const { error } = await this.supabase
      .from('embedding_jobs')
      .insert({ ...data, id });
    
    if (error) throw error;
    return id;
  }

  async updateEmbeddingJob(jobId: string, updates: {
    status?: string;
    processed_chunks?: number;
    error_message?: string;
  }) {
    const { error } = await this.supabase
      .from('embedding_jobs')
      .update(updates)
      .eq('id', jobId);
    
    if (error) throw error;
    return { success: true };
  }

  async getFileById(fileId: string) {
    const { data, error } = await this.supabase
      .from('files')
      .select('*')
      .eq('id', fileId)
      .single();
    
    if (error) throw error;
    return data;
  }

  async getFilesWithExtractedText(unitId?: string): Promise<FileRecord[]> {
    let query = this.supabase
      .from('files')
      .select('*')
      .not('extracted_text', 'is', null)
      .neq('extracted_text', '')
      .order('created_at', { ascending: true });

    if (unitId) {
      query = query.eq('unit_id', unitId);
    }

    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  }

  async getFilesNeedingEmbedding(unitId?: string): Promise<FileRecord[]> {
    const allFiles = await this.getFilesWithExtractedText(unitId);
    if (allFiles.length === 0) return [];

    const fileIds = allFiles.map(f => f.id);

    // Which of these files are FULLY embedded (rows >= latest job total)?
    // Partially-embedded files come back as "needing" so the cron finishes them.
    // This used to be `.in('file_id', fileIds)` on document_embeddings, which
    // failed three ways at scale: (1) the URL grew with the file count and
    // nginx choked on the echoed response headers (HTTP 502), (2) PostgREST's
    // 1000-row cap silently truncated the skip set, and (3) query errors were
    // swallowed, so the cron re-processed the same 10 oldest files forever
    // and never reached files that genuinely needed embeddings. The RPC posts
    // the id list in the request body (fixed-size URL) and errors now throw.
    const { data: existing, error } = await this.supabase.rpc('get_embedded_file_ids', {
      p_file_ids: fileIds,
    });
    if (error) {
      throw new Error(`getFilesNeedingEmbedding: failed to fetch embedded file ids: ${error.message}`);
    }

    const skipIds = new Set<string>(existing ?? []);
    const needing = allFiles.filter(f => !skipIds.has(f.id));

    console.log(
      `[SupabaseService] getFilesNeedingEmbedding total_with_text=${allFiles.length} already_embedded=${skipIds.size} needing=${needing.length}`,
    );

    return needing;
  }

  async deleteEmbeddingsForFile(fileId: string): Promise<void> {
    const { data, error } = await this.supabase
      .from('document_embeddings')
      .delete()
      .eq('file_id', fileId)
      .select('id');
    console.log(`[ReindexEmbeddings] deleteEmbeddingsForFile file=${fileId} deleted=${data?.length ?? 0}`);
    if (error) throw error;
  }
}
