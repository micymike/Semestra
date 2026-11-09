import { Body, Controller, Headers, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SupabaseService } from '../supabase/supabase.service';
import { DiagnosticService } from './diagnostic.service';

@ApiTags('diagnostic')
@Controller('diagnostic')
export class DiagnosticController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly diagnosticService: DiagnosticService,
  ) {}

  @Post('suggest-topics')
  @ApiOperation({ summary: 'Suggest exam-relevant subtopics for a diagnostic run' })
  async suggestTopics(
    @Body() body: { unitName: string; count?: number },
    @Headers('authorization') auth: string,
  ) {
    const user = await this.supabaseService.getCurrentUser(auth);
    return this.diagnosticService.suggestTopics(user.id, body.unitName, body.count ?? 6);
  }
}
