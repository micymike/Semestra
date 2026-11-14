import { IsIn, IsOptional, IsString, IsUUID, IsBoolean, MaxLength, MinLength } from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { IsInt, Max, Min } from 'class-validator';

/**
 * Durable per-user memory kinds.
 *
 * - pref:    how the student wants the tutor to behave ("keep answers short")
 * - fact:    stable fact about the student ("JKUAT BSc Maths CS, 3rd year")
 * - goal:    something they're working toward ("improve Python before finals")
 * - context: one-off background ("exam on Tue, nervous about integrals")
 */
export const MEMORY_KINDS = ['pref', 'fact', 'goal', 'context'] as const;
export type MemoryKind = (typeof MEMORY_KINDS)[number];

/** One memory line-fact. <=280 chars so it always fits the STUDENT MEMORY block. */
export const MEMORY_TEXT_MAX = 280;

/**
 * Shared create shape. Used by POST /memories (the write_memory tool
 * executor) — the HTTP controller passes no guard flags, so PII /
 * injection checks still run on the same fields.
 */
export class CreateMemoryDto {
  @IsString()
  @MinLength(1)
  @MaxLength(MEMORY_TEXT_MAX)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value))
  text: string;

  @IsOptional()
  @IsString()
  @IsIn(MEMORY_KINDS)
  kind?: MemoryKind;

  /** Conversation the fact came from — provenance only, never used for scoping. */
  @IsOptional()
  @IsUUID('4')
  sourceConversationId?: string;

  /**
   * Injection guard input. `true` ONLY when an explicit remember signal was
   * seen in the transcript (user said "remember ..." / "don't forget ...").
   * The AI gateway sets this — a raw HTTP caller can send it but gets no
   * advantage from lying, since the write is always attributed to their own
   * user row.
   */
  @IsOptional()
  @IsBoolean()
  rememberSignal?: boolean;

  /** `true` when `text` was extracted from an uploaded document chunk. */
  @IsOptional()
  @IsBoolean()
  sourceIsDocument?: boolean;
}

export class UpdateMemoryDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(MEMORY_TEXT_MAX)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value))
  text?: string;

  @IsOptional()
  @IsString()
  @IsIn(MEMORY_KINDS)
  kind?: MemoryKind;
}

export class ListMemoriesQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @IsString()
  @IsIn(MEMORY_KINDS)
  kind?: MemoryKind;
}
