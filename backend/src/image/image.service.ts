import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisService } from '../common/redis/redis.service';
import { R2Service } from '../storage/r2.service';
import { SupabaseService } from '../supabase/supabase.service';

export type ImageSize = '1024x1024' | '1024x1792' | '1792x1024';

export interface GeneratedImage {
  id: string;
  prompt: string;
  imageUrl: string;
  size: ImageSize;
  created_at: string;
}

const DEFAULT_IMAGE_ENDPOINT = 'https://sasapay-ai.services.ai.azure.com/openai/v1';
const DEFAULT_IMAGE_DEPLOYMENT = 'FLUX.1-Kontext-pro';
const SIZES: ImageSize[] = ['1024x1024', '1024x1792', '1792x1024'];
// FLUX renders are slow + billed per image: 3 per user per day (UTC).
export const MAX_IMAGES_PER_DAY = 3;

export interface ImageConfig {
  key: string;
  endpoint: string;
  deployment: string;
}

/** Same Azure key as chat — the Foundry openai/v1 endpoint accepts it. */
export function resolveImageConfig(config: ConfigService): ImageConfig {
  const key =
    config.get<string>('AZURE_IMAGE_API_KEY') ||
    config.get<string>('AZURE_API_KEY') ||
    config.get<string>('EXPO_PUBLIC_AZURE_API_KEY') ||
    '';
  if (!key) {
    throw new BadRequestException('Image generation is not set up yet (missing Azure API key).');
  }
  const endpoint = (
    config.get<string>('AZURE_IMAGE_ENDPOINT') || DEFAULT_IMAGE_ENDPOINT
  ).replace(/\/+$/, '');
  const deployment = config.get<string>('AZURE_IMAGE_DEPLOYMENT') || DEFAULT_IMAGE_DEPLOYMENT;
  return { key, endpoint, deployment };
}

@Injectable()
export class ImageService {
  private readonly logger = new Logger(ImageService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly redis: RedisService,
    private readonly r2: R2Service,
    private readonly supabase: SupabaseService,
  ) {}

  async quota(userId: string): Promise<{ used: number; limit: number; remaining: number }> {
    const used = await this.redis.getDailyCount(`image-gen-daily:${userId}`);
    return { used, limit: MAX_IMAGES_PER_DAY, remaining: Math.max(0, MAX_IMAGES_PER_DAY - used) };
  }

  async generate(userId: string, prompt: string, size: ImageSize = '1024x1024'): Promise<GeneratedImage> {
    const clean = (prompt || '').trim().slice(0, 1000);
    if (clean.length < 3) throw new BadRequestException('Describe the image you want.');
    if (!SIZES.includes(size)) throw new BadRequestException('Unsupported image size.');

    const used = await this.redis.incrementDailyCount(`image-gen-daily:${userId}`);
    if (used > MAX_IMAGES_PER_DAY) {
      throw new HttpException(
        "You've used all 3 of today's image generations — come back tomorrow.",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const img = resolveImageConfig(this.config);
    let res: Response;
    try {
      res = await fetch(`${img.endpoint}/images/generations`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${img.key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: img.deployment,
          prompt: clean,
          n: 1,
          size,
          response_format: 'b64_json',
        }),
      });
    } catch (e: any) {
      this.logger.error(`Image request failed: ${e?.message || e}`);
      throw new BadRequestException('Image service is unreachable. Please try again.');
    }
    if (!res.ok) {
      this.logger.warn(`Image generation rejected (${res.status})`);
      throw new BadRequestException(
        res.status === 401 || res.status === 403
          ? 'Image key is invalid. Please try again later.'
          : res.status === 400
            ? 'That prompt was rejected (try simpler, classroom-safe wording).'
            : 'Could not generate that image. Please try again.',
      );
    }
    const data = (await res.json()) as any;
    const b64 = data?.data?.[0]?.b64_json;
    if (!b64) {
      this.logger.warn('Image response carried no b64_json payload');
      throw new BadRequestException('The image came back empty. Please try again.');
    }
    const buffer = Buffer.from(String(b64), 'base64');
    const fileName = `visual_${Date.now()}.png`;
    const uploaded = await this.r2.uploadFile(buffer, {
      unitId: 'course-visuals',
      fileName,
      contentType: 'image/png',
      metadata: { uploaderId: userId, description: clean.slice(0, 200) },
    });

    const client = this.supabase.getClient();
    const { data: row, error } = await client
      .from('image_generations')
      .insert({ user_id: userId, prompt: clean, image_url: uploaded.publicUrl, size })
      .select('id, created_at')
      .single();
    if (error || !row) {
      this.logger.error(`Failed to persist image record for ${userId} (${uploaded.publicUrl})`);
      throw new BadRequestException('Image rendered but could not be saved. Please try again.');
    }
    return { id: row.id, prompt: clean, imageUrl: uploaded.publicUrl, size, created_at: row.created_at };
  }

  async listImages(userId: string) {
    const client = this.supabase.getClient();
    const { data, error } = await client
      .from('image_generations')
      .select('id, prompt, image_url, size, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(30);
    if (error) throw new BadRequestException('Could not load your images.');
    return (data ?? []).map((r: any) => ({
      id: r.id,
      prompt: r.prompt,
      imageUrl: r.image_url,
      size: r.size,
      created_at: r.created_at,
    }));
  }
}
