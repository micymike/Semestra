import {
  Controller,
  Post,
  Get,
  Param,
  Req,
  Res,
  Logger,
  HttpStatus,
  HttpCode,
  Header,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { VisualizationService } from './visualization.service';

@Controller('study/visualizations')
export class VisualizationController {
  private readonly logger = new Logger(VisualizationController.name);

  constructor(private readonly visualizationService: VisualizationService) {}

  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  async createVisualization(@Req() req: Request) {
    const body = req.body as any;
    const visualPlan = body?.visualPlan ?? body;
    if (!visualPlan || !visualPlan.scenes) {
      return { error: 'Invalid visual plan: missing scenes' };
    }
    this.logger.log(`Creating visualization for concept: ${visualPlan.concept ?? 'unknown'}`);
    const job = await this.visualizationService.createJob(visualPlan, body?.sessionId);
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

  @Get(':id/stream')
  @Header('Content-Type', 'video/mp4')
  async streamVideo(@Param('id') id: string, @Res() res: Response) {
    const result = await this.visualizationService.getVideoStream(id);
    if (!result) {
      res.status(404).json({ error: 'Video not found' });
      return;
    }
    res.setHeader('Content-Length', result.size);
    res.setHeader('Content-Type', 'video/mp4');
    res.send(result.stream);
  }
}