/**
 * slides.service.ts — orchestrates the full pipeline:
 * plan (LLM + validate + retry-once) -> render -> QA loop -> R2 upload.
 *
 * Render failure falls back to a simpler single-column layout (config) so
 * the student still gets a deck instead of a 502.
 */
import { Injectable, Logger } from '@nestjs/common';
import { AiGatewayService } from '../ai/ai-gateway.service';
import { R2Service } from '../storage/r2.service';
import { PlannerService } from './planner.service';
import { clampSlideCount, DeckSpec } from './slide-spec';
import { renderDeckToBuffer } from './renderer/deck-renderer';
import { renderSimpleDeckToBuffer } from './renderer/simple-renderer';
import { renderSlidesToImages, runQaLoop, validateOoxml, VisionCall } from './qa';
import { SLIDES_CONFIG } from './slides.config';

export interface SlidesBuildInput {
  topic: string;
  level: string;
  slides: number;
  language: string;
  sourceText?: string;
  unitId?: string;
}

export interface SlidesBuildResult {
  url: string;
  key: string;
  title: string;
  slideCount: number;
  qaIterations: number;
  visualChecked: boolean;
  fallbackUsed: boolean;
}

function safeFileBase(title: string): string {
  const safe = title.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 50);
  return safe || 'semestra_deck';
}

@Injectable()
export class SlidesService {
  private readonly logger = new Logger(SlidesService.name);

  constructor(
    private readonly planner: PlannerService,
    private readonly gateway: AiGatewayService,
    private readonly r2: R2Service,
  ) {}

  private visionCall(userId: string): VisionCall {
    return async (imagePath: string, prompt: string) => {
      const fs = await import('fs');
      const data = await fs.promises.readFile(imagePath, { encoding: 'base64' });
      const ext = imagePath.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
      const res: any = await Promise.race([
        this.gateway.complete({
          userId,
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: prompt },
                { type: 'image_url', image_url: { url: `data:${ext};base64,${data}` } },
              ],
            },
          ],
          action: 'slides_qa',
          feature: 'slides',
          options: { temperature: 0, maxTokens: 400 },
        }),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error('vision timeout')), SLIDES_CONFIG.visionTimeoutMs),
        ),
      ]);
      const text: string =
        res?.choices?.[0]?.message?.content ?? (typeof res === 'string' ? res : '');
      try {
        const start = text.indexOf('{');
        const end = text.lastIndexOf('}');
        if (start === -1 || end <= start) return [];
        const parsed = JSON.parse(text.slice(start, end + 1));
        return Array.isArray(parsed?.issues) ? parsed.issues.map((i: any) => i?.kind).filter(Boolean) : [];
      } catch {
        return [];
      }
    };
  }

  async build(userId: string, input: SlidesBuildInput): Promise<SlidesBuildResult> {
    const slideCount = clampSlideCount(input.slides, SLIDES_CONFIG.minSlides, SLIDES_CONFIG.maxSlides);

    const deck = await this.planner.plan(userId, {
      topic: input.topic,
      level: input.level,
      slideCount,
      language: input.language,
      sourceText: input.sourceText,
    });

    let fallbackUsed = false;
    const render = async (d: DeckSpec): Promise<Buffer> => {
      try {
        return (await renderDeckToBuffer(d, input.topic)).buffer;
      } catch (e: any) {
        if (!SLIDES_CONFIG.simpleLayoutFallback) throw e;
        this.logger.warn(`Full renderer failed, using simple fallback: ${e?.message || e}`);
        fallbackUsed = true;
        return (await renderSimpleDeckToBuffer(d, input.topic)).buffer;
      }
    };

    const qa = await runQaLoop(
      {
        render,
        validate: validateOoxml,
        renderImages: (buffer: Buffer) => renderSlidesToImages(buffer),
        vision: this.visionCall(userId),
        maxIterations: SLIDES_CONFIG.maxQaIterations,
      },
      deck,
    );

    if (SLIDES_CONFIG.requireVisualQa && !qa.visualChecked) {
      throw new Error('Visual QA unavailable (missing renderer binaries) and SLIDES_REQUIRE_VISUAL_QA=1');
    }

    const fileName = `${safeFileBase(deck.title)}_${Date.now()}.pptx`;
    let uploaded;
    try {
      uploaded = await this.r2.uploadFile(Buffer.from(qa.buffer), {
        unitId: input.unitId || 'general',
        fileName,
        contentType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        metadata: { uploaderId: userId, description: `AI slide deck: ${deck.title}` },
      });
    } catch (e: any) {
      throw new Error(`Deck built but upload failed: ${e?.message || e}`);
    }

    return {
      url: uploaded.fileUrl,
      key: uploaded.key,
      title: deck.title,
      slideCount: qa.slideCount,
      qaIterations: qa.iterations,
      visualChecked: qa.visualChecked,
      fallbackUsed,
    };
  }
}
