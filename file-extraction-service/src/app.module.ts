import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { FileExtractionModule } from './file-extraction/file-extraction.module';
import { EmbeddingModule } from './embedding/embedding.module';
import { SupabaseModule } from './supabase/supabase.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    SupabaseModule,
    FileExtractionModule,
    EmbeddingModule,
  ],
})
export class AppModule {}