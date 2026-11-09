import { Module } from '@nestjs/common';
import { AudioModule } from '../audio/audio.module';
import { SupabaseModule } from '../supabase/supabase.module';
import { VoiceController } from './voice.controller';
import { VoiceService } from './voice.service';

@Module({
  imports: [SupabaseModule, AudioModule],
  controllers: [VoiceController],
  providers: [VoiceService],
  exports: [VoiceService],
})
export class VoiceModule {}
