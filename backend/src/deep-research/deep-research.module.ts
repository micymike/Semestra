import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { SupabaseModule } from '../supabase/supabase.module';
import { DeepResearchController } from './deep-research.controller';
import { DeepResearchService } from './deep-research.service';

@Module({
  imports: [SupabaseModule, AiModule],
  controllers: [DeepResearchController],
  providers: [DeepResearchService],
  exports: [DeepResearchService],
})
export class DeepResearchModule {}
