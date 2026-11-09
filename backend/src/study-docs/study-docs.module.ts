import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { EmbeddingModule } from '../embedding/embedding.module';
import { FileExtractionModule } from '../file-extraction/file-extraction.module';
import { SupabaseModule } from '../supabase/supabase.module';
import { StudyDocsController } from './study-docs.controller';
import { StudyDocsService } from './study-docs.service';

@Module({
  imports: [SupabaseModule, EmbeddingModule, FileExtractionModule, AiModule],
  controllers: [StudyDocsController],
  providers: [StudyDocsService],
  exports: [StudyDocsService],
})
export class StudyDocsModule {}
