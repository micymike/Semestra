import { Body, Controller, Headers, HttpException, HttpStatus, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SupabaseService } from '../supabase/supabase.service';
import { SlidesService } from './slides.service';
import { CreateSlidesDto } from './dto';
import { SLIDES_CONFIG } from './slides.config';

@ApiTags('slides')
@Controller('slides')
export class SlidesController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly slidesService: SlidesService,
  ) {}

  @Post()
  @ApiOperation({ summary: 'Generate a polished .pptx deck from a topic (plan -> render -> QA -> URL)' })
  async create(@Body() dto: CreateSlidesDto, @Headers('authorization') auth: string) {
    const user = await this.supabaseService.getCurrentUser(auth);
    try {
      const result = await this.slidesService.build(user.id, {
        topic: dto.topic,
        level: dto.level?.trim() || 'University undergraduate',
        slides: dto.slides ?? SLIDES_CONFIG.defaultSlides,
        language: dto.language?.trim() || 'English',
        sourceText: dto.sourceText,
        unitId: dto.unitId,
      });
      return { success: true, ...result };
    } catch (e: any) {
      throw new HttpException(
        e?.message || 'Slide generation failed. Please try again.',
        HttpStatus.BAD_GATEWAY,
      );
    }
  }
}
