import { Body, Controller, Headers, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SupabaseService } from '../supabase/supabase.service';
import { PracticeService, ProblemType, DifficultyLevel } from './practice.service';

@ApiTags('practice')
@Controller('practice')
export class PracticeController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly practiceService: PracticeService,
  ) {}

  @Post('generate')
  @ApiOperation({ summary: 'Generate adaptive practice problems from study material' })
  async generate(
    @Body() body: {
      sourceId: string;
      sourceTitle: string;
      sourceContent: string;
      topic?: string;
      difficulty?: DifficultyLevel;
      problemTypes?: ProblemType[];
      count: number;
      excludeProblemIds?: string[];
      adaptiveDifficulty?: boolean;
    },
    @Headers('authorization') auth: string,
  ) {
    const user = await this.supabaseService.getCurrentUser(auth);
    const result = await this.practiceService.generate(user.id, body);
    return result;
  }

  @Post('grade-proof')
  @ApiOperation({ summary: 'AI-grade a proof or derivation answer' })
  async gradeProof(
    @Body() body: {
      problemId: string;
      question: string;
      userAnswer: string;
      workedSolution: string;
    },
    @Headers('authorization') auth: string,
  ) {
    const user = await this.supabaseService.getCurrentUser(auth);
    const result = await this.practiceService.gradeProof(
      user.id,
      body.question,
      body.userAnswer,
      body.workedSolution,
    );
    return result;
  }
}