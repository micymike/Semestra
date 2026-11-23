import { Body, Controller, Headers, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SupabaseService } from '../supabase/supabase.service';
import { DetectDto, HumanizeDto } from './dto';
import { HumanizeService } from './humanize.service';

@ApiTags('humanize')
@Controller('humanize')
export class HumanizeController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly humanizeService: HumanizeService,
  ) {}

  @Post('detect')
  @ApiOperation({
    summary: 'Estimate what percentage of a passage reads as AI-generated',
    description:
      'Ensemble estimate (LLM judge + local perplexity model when available + linguistic analysis). ' +
      'Returns a score, confidence band, per-sentence flags, and the evidence behind the number. ' +
      'Scores are statistical estimates, not proof of authorship.',
  })
  async detect(@Body() dto: DetectDto, @Headers('authorization') auth: string) {
    const user = await this.supabaseService.getCurrentUser(auth);
    return this.humanizeService.detect(user.id, dto.text);
  }

  @Post('humanize')
  @ApiOperation({
    summary: 'Rewrite a draft to read human, verified by re-scoring',
    description:
      'Rewrites the passage and re-scores it each round until it reaches the target score ' +
      '(default ≤5%) or rounds run out. Returns the best version plus every round for comparison.',
  })
  async humanize(@Body() dto: HumanizeDto, @Headers('authorization') auth: string) {
    const user = await this.supabaseService.getCurrentUser(auth);
    return this.humanizeService.humanize(user.id, dto.text, dto.targetScore ?? 5, dto.maxRounds ?? 3);
  }
}
