import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SupabaseService } from '../supabase/supabase.service';

export const DEFAULT_QUOTA_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB free

export interface StorageQuota {
  usedBytes: number;
  limitBytes: number;
  percent: number;
}

@Injectable()
export class QuotaService {
  constructor(
    private readonly config: ConfigService,
    private readonly supabase: SupabaseService,
  ) {}

  limitBytes(): number {
    const raw = Number(
      this.config.get<string>('STORAGE_QUOTA_BYTES') || process.env.STORAGE_QUOTA_BYTES || DEFAULT_QUOTA_BYTES,
    );
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : DEFAULT_QUOTA_BYTES;
  }

  async getQuota(userId: string): Promise<StorageQuota> {
    const client = this.supabase.getClient();
    const { data, error } = await client.rpc('user_storage_bytes', { p_user_id: userId });
    if (error) throw error;
    const used = Math.max(0, Number(data) || 0);
    const limit = this.limitBytes();
    return { usedBytes: used, limitBytes: limit, percent: Math.min(100, Math.round((used / limit) * 100)) };
  }

  /** Throws 413 when this upload would overflow the quota. */
  async assertFits(userId: string, incomingBytes: number): Promise<StorageQuota> {
    const quota = await this.getQuota(userId);
    if (quota.usedBytes + incomingBytes > quota.limitBytes) {
      const usedMb = (quota.usedBytes / (1024 * 1024)).toFixed(0);
      const limitGb = (quota.limitBytes / (1024 * 1024 * 1024)).toFixed(0);
      throw new HttpException(
        `Storage full — you've used ${usedMb} MB of ${limitGb} GB. Delete old files to free space.`,
        HttpStatus.PAYLOAD_TOO_LARGE,
      );
    }
    return quota;
  }
}
