import { BadRequestException, Body, Controller, Delete, Get, HttpException, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsOptional, MaxLength } from 'class-validator';
import {
  AudioService,
  countPodcastWords,
  PODCAST_MAX_WORDS,
  overCapPodcastMessage,
} from './audio.service';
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

  @IsString()
  @IsOptional()
  @MaxLength(120)
  title?: string;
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
  @ApiOperation({ summary: 'BETA: 2-speaker study podcast (Azure TTS), 10 min max (~1600 words), one at a time per user' })
  @ApiResponse({ status: 200, description: 'Podcast ready' })
  async podcast(@Body() dto: PodcastDto) {
    // 10-min word cap at the controller layer (the picker enforces it too;
    // the service re-checks the generated script after AI drafting).
    if (dto.text) {
      const words = countPodcastWords(dto.text);
      if (words > PODCAST_MAX_WORDS) {
        throw new BadRequestException(overCapPodcastMessage(words));
      }
    }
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

  @Get('podcasts')
  @ApiOperation({ summary: 'BETA library: list my saved episodes' })
  async list(@Query('userId') userId: string) {
    try {
      const data = await this.audioService.listPodcasts(userId);
      return { success: true, data };
    } catch (error) {
      throw new HttpException(
        { success: false, message: safePublicMessage(error, 'Could not load episodes.', 'audio') },
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  @Delete('podcasts/:id')
  @ApiOperation({ summary: 'BETA library: delete my episode' })
  async remove(@Param('id') id: string, @Query('userId') userId: string) {
    try {
      await this.audioService.deletePodcast(userId, id);
      return { success: true, message: 'Deleted' };
    } catch (error) {
      throw new HttpException(
        { success: false, message: safePublicMessage(error, 'Could not delete.', 'audio') },
        HttpStatus.BAD_REQUEST,
      );
    }
  }
}
