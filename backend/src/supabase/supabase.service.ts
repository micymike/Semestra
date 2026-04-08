import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'crypto';

@Injectable()
export class SupabaseService {
  private supabase: SupabaseClient;

  constructor(private configService: ConfigService) {
    const supabaseUrl = this.configService.get<string>('SUPABASE_URL');
    const supabaseKey = this.configService.get<string>('SUPABASE_SERVICE_ROLE_KEY');
    
    this.supabase = createClient(supabaseUrl, supabaseKey);
  }

  getClient(): SupabaseClient {
    return this.supabase;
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
    const { error } = await this.supabase
      .from('document_embeddings')
      .insert({
        id: data.id,
        file_id: data.file_id,
        unit_id: data.unit_id,
        chunk_text: data.chunk_text,
        chunk_index: data.chunk_index,
        embedding: JSON.stringify(data.embedding),
      });
    
    if (error) throw error;
    return { success: true };
  }

  async updateFileProcessingStatus(fileId: string, status: string, extractedText?: string) {
    const updateData: any = { processing_status: status };
    if (extractedText) {
      updateData.extracted_text = extractedText;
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
}