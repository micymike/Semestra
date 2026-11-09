import { Body, Controller, Get, Headers, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SupabaseService } from '../supabase/supabase.service';
import { DeepResearchService, type ResearchDepth } from './deep-research.service';

@ApiTags('deep-research')
@Controller('deep-research')
export class DeepResearchController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly deepResearchService: DeepResearchService,
  ) {}

  @Post('run')
  @ApiOperation({ summary: 'Run a cited multi-source research report (slow: ~1-2 min)' })
  async run(
    @Body() body: { topic: string; depth?: ResearchDepth },
    @Headers('authorization') auth: string,
  ) {
    const user = await this.supabaseService.getCurrentUser(auth);
    return this.deepResearchService.run(user.id, body.topic, body.depth ?? 'standard');
  }

  @Get()
  @ApiOperation({ summary: 'List my research reports' })
  async list(@Headers('authorization') auth: string) {
    const user = await this.supabaseService.getCurrentUser(auth);
    return this.deepResearchService.listReports(user.id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get one research report' })
  async getOne(@Param('id') id: string, @Headers('authorization') auth: string) {
    const user = await this.supabaseService.getCurrentUser(auth);
    return this.deepResearchService.getReport(user.id, id);
  }
}
