import { Body, Controller, Headers, Post, Sse } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Observable, map } from 'rxjs';
import { SupabaseService } from '../supabase/supabase.service';
import { AiGatewayService } from './ai-gateway.service';
import { AiCompleteDto } from './dto';

@ApiTags('ai')
@Controller('ai')
export class AiController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly aiGateway: AiGatewayService,
  ) {}

  @Post('complete')
  @ApiOperation({ summary: 'Authenticated Azure AI completion gateway' })
  async complete(@Body() dto: AiCompleteDto, @Headers('authorization') auth: string) {
    const user = await this.supabaseService.getCurrentUser(auth);
    const response = await this.aiGateway.complete({
      userId: user.id,
      messages: dto.messages,
      action: 'ai_chat',
      options: dto.options,
    });

    return { success: true, response };
  }

  @Post('quiz-complete')
  @ApiOperation({ summary: 'Authenticated Azure quiz generation gateway' })
  async quizComplete(@Body() dto: AiCompleteDto, @Headers('authorization') auth: string) {
    const user = await this.supabaseService.getCurrentUser(auth);
    const response = await this.aiGateway.complete({
      userId: user.id,
      messages: dto.messages,
      action: 'quiz_generator',
      options: dto.options,
    });

    return { success: true, response };
  }

  @Post('essay')
  @ApiOperation({ summary: 'Streaming essay generation (SSE)' })
  @Sse('essay')
  essayStream(@Body() dto: AiCompleteDto, @Headers('authorization') auth: string): Observable<{ data: string }> {
    return new Observable((observer) => {
      this.supabaseService.getCurrentUser(auth)
        .then((user) => {
          const essayPages = dto.essayOptions?.pages ?? 5;
          const maxTokens = Math.min(essayPages * 2000, 16000);

          const stream$ = this.aiGateway.completeEssay({
            userId: user.id,
            messages: dto.messages,
            options: {
              temperature: dto.options?.temperature ?? 0.65,
              maxTokens,
            },
          });

          stream$.subscribe({
            next: (chunk) => observer.next({ data: JSON.stringify(chunk) }),
            error: (err) => observer.error(err),
            complete: () => observer.complete(),
          });
        })
        .catch((err) => observer.error(err));
    });
  }
}
