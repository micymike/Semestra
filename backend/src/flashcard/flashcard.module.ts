import { Module } from '@nestjs/common';
import { FileExtractionModule } from '../file-extraction/file-extraction.module';
import { FlashcardController } from './flashcard.controller';
import { FlashcardService } from './flashcard.service';

@Module({
  imports: [FileExtractionModule],
  controllers: [FlashcardController],
  providers: [FlashcardService],
  exports: [FlashcardService],
})
export class FlashcardModule {}
