import { Module } from '@nestjs/common';
import { SupabaseModule } from '../supabase/supabase.module';
import { AiController } from './ai.controller';
import { AiGatewayService } from './ai-gateway.service';
import { YouTubeSearchService } from './youtube-search.service';
import { EssayResearchService } from './essay-research.service';
import { MemoriesModule } from '../memories/memories.module';
import { EmbeddingModule } from '../embedding/embedding.module';
import { HelpSemestraService } from './help-semestra/help-semestra.service';
import { AttachmentRagService } from './attachment-rag.service';

@Module({
  imports: [SupabaseModule, MemoriesModule, EmbeddingModule],
  controllers: [AiController],
  providers: [AiGatewayService, YouTubeSearchService, EssayResearchService, HelpSemestraService, AttachmentRagService],
  exports: [AiGatewayService, YouTubeSearchService, EssayResearchService, HelpSemestraService, AttachmentRagService],
})
export class AiModule {}
