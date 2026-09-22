import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { FileExtractionController } from './file-extraction.controller';
import { FileExtractionService } from './file-extraction.service';
import { EmbeddingCronService } from './embedding-cron.service';
import { TextExtractionService } from './text-extraction.service';
import { EmbeddingModule } from '../embedding/embedding.module';
import { StorageModule } from '../storage/storage.module';
import { AiModule } from '../ai/ai.module';

@Module({
  imports: [ScheduleModule.forRoot(), EmbeddingModule, StorageModule, AiModule],
  controllers: [FileExtractionController],
  providers: [FileExtractionService, TextExtractionService, EmbeddingCronService],
  exports: [FileExtractionService, TextExtractionService, EmbeddingCronService],
})
export class FileExtractionModule {}