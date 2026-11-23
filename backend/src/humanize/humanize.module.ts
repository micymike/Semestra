import { Module } from '@nestjs/common';
import { SupabaseModule } from '../supabase/supabase.module';
import { AiModule } from '../ai/ai.module';
import { HumanizeController } from './humanize.controller';
import { HumanizeService } from './humanize.service';

@Module({
  imports: [SupabaseModule, AiModule],
  controllers: [HumanizeController],
  providers: [HumanizeService],
  exports: [HumanizeService],
})
export class HumanizeModule {}
