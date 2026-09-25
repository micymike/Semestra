import { Body, Controller, Headers, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { SupabaseService } from '../supabase/supabase.service';
import { ExamSimulatorService, ExamQuestionType } from './exam-simulator.service';

@ApiTags('exam-simulator')
@Controller('exam-simulator')
export class ExamSimulatorController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly examSimulatorService: ExamSimulatorService,
  ) {}

  @Post('generate')
  @ApiOperation({ summary: 'Generate a timed exam from study material' })
  async generate(
    @Body() body: {
      sourceId: string;
      sourceTitle: string;
      sourceContent: string;
      questionCount: number;
      questionTypes: ExamQuestionType[];
      durationMinutes: number;
    },
    @Headers('authorization') auth: string,
  ) {
    const user = await this.supabaseService.getCurrentUser(auth);
    const result = await this.examSimulatorService.generate(
      user.id,
      body.sourceId,
      body.sourceTitle,
      body.sourceContent,
      body.questionCount,
      body.questionTypes,
      body.durationMinutes,
    );
    return result;
  }

  @Post('grade-exam')
  @ApiOperation({ summary: 'Grade exam answers using AI' })
  async gradeExam(
    @Body() body: {
      items: { questionId: string; question: string; correctAnswer: string; userAnswer: string; maxMarks: number }[];
    },
    @Headers('authorization') auth: string,
  ) {
    const user = await this.supabaseService.getCurrentUser(auth);
    return await this.examSimulatorService.gradeExam(user.id, body.items);
  }
}