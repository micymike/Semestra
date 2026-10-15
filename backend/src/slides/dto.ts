import { IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { SLIDES_CONFIG } from './slides.config';

export class CreateSlidesDto {
  @IsString()
  @MaxLength(300)
  topic!: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  level?: string;

  @IsOptional()
  @IsInt()
  @Min(SLIDES_CONFIG.minSlides)
  @Max(SLIDES_CONFIG.maxSlides)
  slides?: number;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  language?: string;

  @IsOptional()
  @IsString()
  @MaxLength(12000)
  sourceText?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  unitId?: string;
}
