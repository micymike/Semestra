import {
  BadRequestException,
  Body,
  Controller,
  Headers,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SupabaseService } from '../supabase/supabase.service';
import { VoiceService } from './voice.service';

@ApiTags('voice')
@Controller('voice')
export class VoiceController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly voiceService: VoiceService,
  ) {}

  @Post('transcribe')
  @ApiOperation({ summary: 'Transcribe a voice note (Azure Speech, ~60s max)' })
  @UseInterceptors(FileInterceptor('audio', { limits: { fileSize: 10 * 1024 * 1024 } }))
  async transcribe(@UploadedFile() file: Express.Multer.File, @Headers('authorization') auth: string) {
    const user = await this.supabaseService.getCurrentUser(auth);
    if (!file?.buffer?.length) {
      throw new BadRequestException('Attach an audio recording.');
    }
    return this.voiceService.transcribe(user.id, file.buffer, file.mimetype);
  }

  @Post('speak')
  @ApiOperation({ summary: 'Read text aloud (Gemini voice, Azure fallback; roast preset forces Azure prosody)' })
  async speak(
    @Body() body: { text: string; preset?: 'tutor' | 'roast' | string; prosody?: { pitch?: number; volume?: number }; tier?: number },
    @Headers('authorization') auth: string,
  ) {
    const user = await this.supabaseService.getCurrentUser(auth);
    // Opts are optional and numeric-only; backend clamps + owns the SSML.
    // General tutor callers send { text } only — delivery unchanged.
    const opts = body?.preset || body?.prosody || body?.tier !== undefined
      ? { preset: body.preset, prosody: body.prosody, tier: body.tier }
      : undefined;
    return this.voiceService.speak(user.id, body.text, opts);
  }
}
