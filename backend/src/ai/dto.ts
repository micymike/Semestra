import { Allow, IsArray, IsIn, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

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
}
