import { Module } from '@nestjs/common';
import { SupabaseModule } from '../supabase/supabase.module';
import { AiController } from './ai.controller';
import { AiGatewayService } from './ai-gateway.service';
import { YouTubeSearchService } from './youtube-search.service';

@Module({
  imports: [SupabaseModule],
  controllers: [AiController],
  providers: [AiGatewayService, YouTubeSearchService],
  exports: [AiGatewayService, YouTubeSearchService],
})
export class AiModule {}
