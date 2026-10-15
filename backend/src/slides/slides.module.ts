import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { StorageModule } from '../storage/storage.module';
import { SupabaseModule } from '../supabase/supabase.module';
import { SlidesController } from './slides.controller';
import { SlidesService } from './slides.service';
import { PlannerService } from './planner.service';

@Module({
  imports: [AiModule, StorageModule, SupabaseModule],
  controllers: [SlidesController],
  providers: [SlidesService, PlannerService],
  exports: [SlidesService],
})
export class SlidesModule {}
