import { Body, Controller, Headers, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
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
  @ApiOperation({ summary: 'Authenticated, subscription-gated AI completion gateway' })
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
  @ApiOperation({ summary: 'Authenticated, subscription-gated quiz generation AI gateway' })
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
}
