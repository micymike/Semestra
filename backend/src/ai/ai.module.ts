import { Module } from '@nestjs/common';
import { SupabaseModule } from '../supabase/supabase.module';
import { AiController } from './ai.controller';
import { AiGatewayService } from './ai-gateway.service';
import { YouTubeSearchService } from './youtube-search.service';
import { EssayResearchService } from './essay-research.service';
import { MemoriesModule } from '../memories/memories.module';

@Module({
  imports: [SupabaseModule, MemoriesModule],
  controllers: [AiController],
  providers: [AiGatewayService, YouTubeSearchService, EssayResearchService],
  exports: [AiGatewayService, YouTubeSearchService, EssayResearchService],
})
export class AiModule {}
