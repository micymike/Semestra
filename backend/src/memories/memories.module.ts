import { Module } from '@nestjs/common';
import { SupabaseModule } from '../supabase/supabase.module';
import { EmbeddingModule } from '../embedding/embedding.module';
import { MemoriesController } from './memories.controller';
import { MemoriesService } from './memories.service';

/**
 * Durable per-user memory. SupabaseModule is @Global (client + user lookup);
 * EmbeddingModule only supplies generateEmbedding() for near-duplicate
 * detection — writes survive embedding outages with NULL vectors.
 */
@Module({
  imports: [SupabaseModule, EmbeddingModule],
  controllers: [MemoriesController],
  providers: [MemoriesService],
  exports: [MemoriesService],
})
export class MemoriesModule {}
