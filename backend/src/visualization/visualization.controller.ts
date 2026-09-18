import {
  Controller,
  Post,
  Get,
  Body,
  Param,
  Logger,
  HttpStatus,
  HttpCode,
} from '@nestjs/common';
import { VisualizationService } from './visualization.service';
import { CreateVisualizationDto } from './dto/create-visualization.dto';

@Controller('study/visualizations')
export class VisualizationController {
  private readonly logger = new Logger(VisualizationController.name);

  constructor(private readonly visualizationService: VisualizationService) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  async createVisualization(@Body() dto: CreateVisualizationDto) {
    this.logger.log(`Creating visualization for concept: ${dto.visualPlan.concept}`);
    const job = await this.visualizationService.createJob(dto);
    return {
      id: job.id,
      status: job.status,
      planHash: job.planHash,
    };
  }

  @Get(':id')
  async getVisualizationStatus(@Param('id') id: string) {
    const job = await this.visualizationService.getJob(id);
    if (!job) {
      return { status: 'not_found' };
    }
    return {
      id: job.id,
      status: job.status,
      videoUrl: job.videoUrl,
      error: job.error,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt,
    };
  }

  @Get(':id/video')
  async getVideoUrl(@Param('id') id: string) {
    const job = await this.visualizationService.getJob(id);
    if (!job || job.status !== 'complete' || !job.videoUrl) {
      return { available: false };
    }
    return {
      available: true,
      videoUrl: job.videoUrl,
    };
  }
}