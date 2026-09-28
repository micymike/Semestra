import { Module } from '@nestjs/common';
import { FileExtractionModule } from '../file-extraction/file-extraction.module';
import { AiModule } from '../ai/ai.module';
import { FlashcardController } from './flashcard.controller';
import { FlashcardService } from './flashcard.service';

@Module({
  imports: [FileExtractionModule, AiModule],
  controllers: [FlashcardController],
  providers: [FlashcardService],
  exports: [FlashcardService],
})
export class FlashcardModule {}
