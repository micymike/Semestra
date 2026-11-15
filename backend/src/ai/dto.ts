import { Allow, IsArray, IsIn, IsInt, IsObject, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class AiMessageDto {
  @IsString()
  @IsIn(['system', 'user', 'assistant'])
  role: 'system' | 'user' | 'assistant';

  @Allow()
  content: unknown;
}

export class AiCompleteDto {
  @IsArray()
  messages: AiMessageDto[];

  @IsOptional()
  @IsString()
  @MaxLength(80)
  intent?: string;

  @IsOptional()
  @IsString()
  @IsIn(['quiz_generator', 'flashcards', 'ai_chat', 'ai_transcription', 'essay'])
  action?: string;

  @IsOptional()
  @IsObject()
  essayOptions?: {
    pages?: number;
    topic?: string;
    documentContext?: string;
  };

  @IsOptional()
  @IsObject()
  options?: {
    temperature?: number;
    maxTokens?: number;
  };

  @IsOptional()
  @IsString()
  @MaxLength(100)
  model?: string;

  /**
   * Stored-image references the gateway resolves server-side
   * ({bucket, path} pairs under the caller's own chat-images/ prefix).
   * Lets retries send zero bytes: no CORS, no edge cache involved.
   */
  @IsOptional()
  @IsArray()
  imageRefs?: { bucket: string; path: string }[];
}

export class EssayResearchDto {
  @IsString()
  @MaxLength(500)
  topic: string;

  @IsOptional()
  @IsInt()
  @Min(3)
  @Max(8)
  maxSources?: number;
}
