import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EmbeddingModule } from './embedding/embedding.module';
import { FileExtractionModule } from './file-extraction/file-extraction.module';
import { FlashcardModule } from './flashcard/flashcard.module';
import { SupabaseModule } from './supabase/supabase.module';
import { StorageModule } from './storage/storage.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    SupabaseModule,
    FileExtractionModule,
    FlashcardModule,
    EmbeddingModule,
    StorageModule,
  ],
})
export class AppModule {}