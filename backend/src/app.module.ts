import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { EmbeddingModule } from './embedding/embedding.module';
import { FileExtractionModule } from './file-extraction/file-extraction.module';
import { FlashcardModule } from './flashcard/flashcard.module';
import { SupabaseModule } from './supabase/supabase.module';
import { StorageModule } from './storage/storage.module';
import { AiModule } from './ai/ai.module';
import { RedisModule } from './common/redis/redis.module';
import { VisualizationModule } from './visualization/visualization.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    ThrottlerModule.forRoot([{
      ttl: 60000,
      limit: 60,
    }]),
    SupabaseModule,
    FileExtractionModule,
    FlashcardModule,
    EmbeddingModule,
    StorageModule,
    RedisModule,
    AiModule,
    VisualizationModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
