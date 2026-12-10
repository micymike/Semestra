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
import { SummaryModule } from './summary/summary.module';
import { ExamSimulatorModule } from './exam-simulator/exam-simulator.module';
import { PracticeModule } from './practice/practice.module';
import { AuthModule } from './auth/auth.module';
import { AudioModule } from './audio/audio.module';
import { PaymentModule } from './payment/payment.module';

import { DeepResearchModule } from './deep-research/deep-research.module';
import { VoiceModule } from './voice/voice.module';
import { ImageModule } from './image/image.module';
import { DiagnosticModule } from './diagnostic/diagnostic.module';
import { MemoriesModule } from './memories/memories.module';
import { HumanizeModule } from './humanize/humanize.module';
import { WrapModule } from './wrap/wrap.module';
import { StudyRoomsModule } from './study-rooms/study-rooms.module';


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
    SummaryModule,
    ExamSimulatorModule,
    PracticeModule,
    AuthModule,
    AudioModule,
    PaymentModule,

    DeepResearchModule,
    VoiceModule,
    ImageModule,
    DiagnosticModule,
    MemoriesModule,
    HumanizeModule,
    WrapModule,
    StudyRoomsModule,

  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
  ],
})
export class AppModule {}
