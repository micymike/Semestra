import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import { exec } from 'child_process';
import { promisify } from 'util';
import * as path from 'path';
import * as fs from 'fs/promises';
import { v4 as uuidv4 } from 'uuid';

import {
  VisualizationJob,
  VisualizationJobStatus,
  VisualPlan,
  ValidationResult,
} from '../../src/visualization/types';

const execAsync = promisify(exec);

@Injectable()
export class VisualizationService {
  private readonly logger = new Logger(VisualizationService.name);
  private readonly jobs = new Map<string, VisualizationJob>();
  private readonly renderScriptPath: string;
  private readonly validateScriptPath: string;
  private readonly dockerImage: string;
  private readonly timeoutMs: number;
  private readonly outputQuality: string;
  private readonly ttsVoice: string;

  constructor(private readonly config: ConfigService) {
    this.renderScriptPath = path.join(process.cwd(), 'scripts', 'render', 'render_worker.py');
    this.validateScriptPath = path.join(process.cwd(), 'scripts', 'render', 'validate_math.py');
    this.dockerImage = this.config.get<string>('VISUALIZATION_DOCKER_IMAGE', 'semestra-manim:latest');
    this.timeoutMs = this.config.get<number>('VISUALIZATION_TIMEOUT_MS', 120000);
    this.outputQuality = this.config.get<string>('VISUALIZATION_OUTPUT_QUALITY', 'ql');
    this.ttsVoice = this.config.get<string>('TTS_VOICE', 'en-US-JennyNeural');
  }

  async createJob(visualPlan: VisualPlan, sessionId?: string): Promise<VisualizationJob> {
    const planHash = this.hashPlan(visualPlan);

    const existing = this.findCachedJob(planHash);
    if (existing && existing.status === 'complete' && existing.videoUrl) {
      this.logger.log(`Cache hit for plan hash ${planHash}`);
      return existing;
    }

    const job: VisualizationJob = {
      id: uuidv4(),
      userId: 'system',
      sessionId,
      status: 'pending',
      visualPlan,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      planHash,
    };

    this.jobs.set(job.id, job);
    this.processJob(job.id).catch((err) => {
      this.logger.error(`Job ${job.id} failed: ${err.message}`);
      this.updateJob(job.id, { status: 'failed', error: err.message });
    });

    return job;
  }

  async getJob(id: string): Promise<VisualizationJob | null> {
    return this.jobs.get(id) || null;
  }

  private async processJob(jobId: string): Promise<void> {
    const job = this.jobs.get(jobId);
    if (!job) return;

    try {
      this.updateJob(jobId, { status: 'validating' });
      const validation = await this.validateMath(job.visualPlan);
      if (!validation.valid) {
        const errorMsg = validation.issues
          .filter((i) => i.severity === 'error')
          .map((i) => `${i.object_id}.${i.field}: ${i.message}`)
          .join('; ');
        throw new BadRequestException(`Math validation failed: ${errorMsg}`);
      }

      this.updateJob(jobId, { status: 'rendering' });
      const videoPath = await this.renderVideo(job.visualPlan, jobId);

      this.updateJob(jobId, { status: 'complete', videoUrl: videoPath });
      this.logger.log(`Job ${jobId} completed: ${videoPath}`);
    } catch (error) {
      this.logger.error(`Job ${jobId} processing error: ${error.message}`);
      this.updateJob(jobId, { status: 'failed', error: error.message });
    }
  }

  private async validateMath(plan: VisualPlan): Promise<ValidationResult> {
    const planJson = JSON.stringify(plan);
    const workDir = path.join('/tmp/semestra-viz', `val_${Date.now()}`);
    const planFile = path.join(workDir, 'plan.json');

    try {
      await fs.mkdir(workDir, { recursive: true });
      await fs.writeFile(planFile, planJson);

      const cmd = [
        'docker run --rm',
        `-v "${workDir}:/work"`,
        this.dockerImage,
        'python3 /app/validate_math.py',
        '/work/plan.json',
      ].join(' ');

      const { stdout } = await execAsync(cmd, { timeout: 30000 });
      const result: ValidationResult = JSON.parse(stdout.trim());
      return result;
    } catch (error) {
      this.logger.warn(`Validation script failed, treating as warning: ${error.message}`);
      return { valid: true, issues: [] };
    } finally {
      await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  private async renderVideo(plan: VisualPlan, jobId: string): Promise<string> {
    const planJson = JSON.stringify(plan);
    const workDir = path.join('/tmp/semestra-viz', `viz_${jobId}`);
    const planFile = path.join(workDir, 'plan.json');
    const outputFile = path.join(workDir, 'output.mp4');
    const videosDir = path.join('/tmp/semestra-viz', 'videos');
    const persistentFile = path.join(videosDir, `${jobId}.mp4`);

    await fs.mkdir(workDir, { recursive: true });
    await fs.mkdir(videosDir, { recursive: true });
    await fs.writeFile(planFile, planJson);

    const dockerCmd = [
      'docker run --rm',
      `--memory ${this.config.get<string>('VISUALIZATION_MEMORY_LIMIT', '2g')}`,
      `--cpus ${this.config.get<string>('VISUALIZATION_CPU_LIMIT', '2')}`,
      `--name viz_${jobId}`,
      `-v "${workDir}:/work"`,
      '-w /work',
      this.dockerImage,
      'python3 /app/render_worker.py',
      `/work/plan.json`,
      `/work/output.mp4`,
      `--quality ${this.outputQuality}`,
      `--voice ${this.ttsVoice}`,
    ].join(' ');

    try {
      await execAsync(dockerCmd, { timeout: this.timeoutMs });
      await fs.copyFile(outputFile, persistentFile);
      const videoUrl = `/study/visualizations/${jobId}/stream`;
      return videoUrl;
    } catch (error) {
      throw new Error(`Rendering failed: ${error.message}`);
    } finally {
      await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  async getVideoStream(jobId: string): Promise<{ stream: Buffer; size: number } | null> {
    const videosDir = path.join('/tmp/semestra-viz', 'videos');
    const filePath = path.join(videosDir, `${jobId}.mp4`);
    try {
      const stat = await fs.stat(filePath);
      const data = await fs.readFile(filePath);
      return { stream: data, size: stat.size };
    } catch {
      return null;
    }
  }

  private hashPlan(plan: VisualPlan): string {
    const normalized = JSON.stringify(plan, Object.keys(plan).sort());
    return createHash('sha256').update(normalized).digest('hex').slice(0, 32);
  }

  private findCachedJob(planHash: string): VisualizationJob | null {
    for (const job of this.jobs.values()) {
      if (job.planHash === planHash && job.status === 'complete' && job.videoUrl) {
        return job;
      }
    }
    return null;
  }

  private updateJob(id: string, updates: Partial<VisualizationJob>): void {
    const job = this.jobs.get(id);
    if (!job) return;
    Object.assign(job, updates, { updatedAt: new Date().toISOString() });
    this.jobs.set(id, job);
  }
}