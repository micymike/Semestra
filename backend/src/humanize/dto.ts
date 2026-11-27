import { IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

/** Shared bounds: detectors are noise below ~200 chars and too expensive above the cap. */
export const HUMANIZE_MIN_CHARS = 200;
export const HUMANIZE_MAX_CHARS = 10000;

export class DetectDto {
  @IsString()
  @MinLength(HUMANIZE_MIN_CHARS, {
    message: `Text must be at least ${HUMANIZE_MIN_CHARS} characters — shorter passages cannot be scored reliably.`,
  })
  @MaxLength(HUMANIZE_MAX_CHARS, {
    message: `Text must be at most ${HUMANIZE_MAX_CHARS} characters per scan. Split longer documents and scan each part.`,
  })
  text: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;
}

export class HumanizeDto {
  @IsString()
  @MinLength(HUMANIZE_MIN_CHARS, {
    message: `Text must be at least ${HUMANIZE_MIN_CHARS} characters — shorter passages cannot be scored reliably.`,
  })
  @MaxLength(HUMANIZE_MAX_CHARS, {
    message: `Text must be at most ${HUMANIZE_MAX_CHARS} characters per run. Split longer documents first.`,
  })
  text: string;

  /** Target AI-footprint score (0-100). Default 5. */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(30)
  targetScore?: number;

  /** Rewrite→rescore rounds. Default 3 (detect + up to 3 rewrites + 3 rescores ≈ 7 gateway calls). */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(4)
  maxRounds?: number;
}
