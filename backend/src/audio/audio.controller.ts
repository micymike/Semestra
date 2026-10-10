import { Body, Controller, HttpException, HttpStatus, Post } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsOptional, MaxLength } from 'class-validator';
import { AudioService } from './audio.service';
import { safePublicMessage } from '../common/safe-error';

class SpeakDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  text: string;

  @IsString()
  @IsOptional()
  userId?: string;

  @IsString()
  @IsOptional()
  unitId?: string;

  @IsString()
  @IsOptional()
  voice?: string;
}

class PodcastDto {
  @IsString()
  @IsNotEmpty()
  userId: string;

  @IsString()
  @IsOptional()
  @MaxLength(15000)
  text?: string;

  @IsString()
  @IsOptional()
  fileId?: string;

  @IsString()
  @IsOptional()
  unitId?: string;
}

@ApiTags('audio')
@Controller('audio')
export class AudioController {
  constructor(private readonly audioService: AudioService) {}

  @Post('speak')
  @ApiOperation({ summary: 'Single-voice TTS (warm tutor) → R2 mp3/wav URL' })
  @ApiResponse({ status: 200, description: 'Audio generated' })
  async speak(@Body() dto: SpeakDto) {
    try {
      const result = await this.audioService.speak(dto);
      return { success: true, message: 'Audio ready', data: result };
    } catch (error) {
      const status = (error as any)?.status ?? HttpStatus.BAD_REQUEST;
      throw new HttpException(
        {
          success: false,
          message: safePublicMessage(error, 'Could not generate audio. Please try again.', 'audio'),
        },
        status,
      );
    }
  }

  @Post('podcast')
  @ApiOperation({ summary: 'BETA: 2-speaker study podcast, 10 min max, one at a time per user' })
  @ApiResponse({ status: 200, description: 'Podcast ready' })
  async podcast(@Body() dto: PodcastDto) {
    try {
      const result = await this.audioService.podcastBeta(dto);
      return { success: true, message: 'Podcast ready 🎙️', data: result };
    } catch (error) {
      const status = (error as any)?.status ?? HttpStatus.BAD_REQUEST;
      throw new HttpException(
        {
          success: false,
          message: safePublicMessage(error, 'Could not cook your podcast. Please try again.', 'audio'),
        },
        status,
      );
    }
  }
}
