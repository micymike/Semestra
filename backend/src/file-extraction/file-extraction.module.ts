import { Module } from '@nestjs/common';
import { FileExtractionController } from './file-extraction.controller';
import { FileExtractionService } from './file-extraction.service';
import { TextExtractionService } from './text-extraction.service';
import { EmbeddingModule } from '../embedding/embedding.module';

@Module({
  imports: [EmbeddingModule],
  controllers: [FileExtractionController],
  providers: [FileExtractionService, TextExtractionService],
  exports: [FileExtractionService, TextExtractionService],
})
export class FileExtractionModule {}