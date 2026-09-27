import { Module } from '@nestjs/common';
import { SupabaseModule } from '../supabase/supabase.module';
import { AiModule } from '../ai/ai.module';
import { FileExtractionModule } from '../file-extraction/file-extraction.module';
import { ExamSimulatorController } from './exam-simulator.controller';
import { ExamSimulatorService } from './exam-simulator.service';

@Module({
  imports: [SupabaseModule, AiModule, FileExtractionModule],
  controllers: [ExamSimulatorController],
  providers: [ExamSimulatorService],
  exports: [ExamSimulatorService],
})
export class ExamSimulatorModule {}