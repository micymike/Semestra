import { Body, Controller, Headers, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SupabaseService } from '../supabase/supabase.service';
import { SummaryService, SummaryStyle } from './summary.service';

@ApiTags('summary')
@Controller('summary')
export class SummaryController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly summaryService: SummaryService,
  ) {}

  @Post('generate')
  @ApiOperation({ summary: 'Generate an AI summary of study material' })
  async generate(
    @Body() body: {
      sourceId: string;
      sourceType?: string;
      sourceContent: string;
      sourceTitle: string;
      summaryStyle: SummaryStyle;
      targetPages?: number;
    },
    @Headers('authorization') auth: string,
  ) {
    const user = await this.supabaseService.getCurrentUser(auth);
    const result = await this.summaryService.generate(
      user.id,
      body.sourceId,
      body.sourceContent,
      body.sourceTitle,
      body.summaryStyle || 'bullet',
      body.targetPages,
    );
    return result;
  }
}