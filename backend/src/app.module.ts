import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { EmbeddingModule } from './embedding/embedding.module';
import { FileExtractionModule } from './file-extraction/file-extraction.module';
import { FlashcardModule } from './flashcard/flashcard.module';
import { SupabaseModule } from './supabase/supabase.module';
import { StorageModule } from './storage/storage.module';
import { SubscriptionsModule } from './subscriptions/subscriptions.module';
import { AiModule } from './ai/ai.module';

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
    SubscriptionsModule,
    AiModule,
  ],
})
export class AppModule {}
