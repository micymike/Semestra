import { Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SupabaseService } from '../supabase/supabase.service';
import { buildWrap, reportingEnd, validateEvidence, WRAP_SOURCES, WRAP_START, WRAP_VERSION, WrapEvidence, WrapSnapshot, WrapSource } from './wrap-story';

@Injectable()
export class WrapService {
  private readonly logger = new Logger(WrapService.name);
  private readonly pending = new Map<string, Promise<WrapSnapshot>>();
  constructor(private readonly supabase: SupabaseService, private readonly config: ConfigService) {}

  async getSnapshot(authHeader: string): Promise<WrapSnapshot> {
    if (this.config.get<string>('WRAP_2026_ENABLED') === 'false') throw new NotFoundException();
    const user = await this.supabase.getCurrentUser(authHeader);
    const now = new Date();
    if (now.getTime() <= Date.parse(WRAP_START)) throw new NotFoundException();
    const key = user.id;
    const existing = this.pending.get(key);
    if (existing) return existing;
    const task = this.load(key, now);
    this.pending.set(key, task);
    try { return await task; } finally { this.pending.delete(key); }
  }

  private async load(userId: string, now: Date): Promise<WrapSnapshot> {
    const client = this.supabase.getClient();
    const cached = await client.from('wrap_snapshots').select('snapshot, expires_at').eq('user_id', userId).abortSignal(AbortSignal.timeout(2000)).maybeSingle();
    if (!cached.error && cached.data && Date.parse(cached.data.expires_at) > now.getTime() &&
      cached.data.snapshot?.version === WRAP_VERSION && cached.data.snapshot?.period?.preview === (now.getTime() < Date.parse('2026-12-31T21:00:00.000Z'))) {
      return cached.data.snapshot as WrapSnapshot;
    }
    const results = await Promise.allSettled(WRAP_SOURCES.map(async (source) => {
      const { data, error } = await client.rpc('wrap_2026_source', {
        p_user_id: userId, p_source: source, p_start: WRAP_START, p_end: reportingEnd(now),
      }).abortSignal(AbortSignal.timeout(8000));
      if (error) throw new Error(error.code ?? 'Aggregate source unavailable');
      return validateEvidence(data);
    }));
    const evidence: Partial<Record<WrapSource, WrapEvidence>> = {};
    results.forEach((result, i) => {
      if (result.status === 'fulfilled') evidence[WRAP_SOURCES[i]] = result.value;
      else this.logger.warn('Wrap aggregate unavailable: ' + WRAP_SOURCES[i]);
    });
    // Missing sources must not turn a failed preparation into a welcome story.
    if (!Object.keys(evidence).length || (Object.values(evidence).every((row) => row.count === 0) && results.some((r) => r.status === 'rejected'))) {
      throw new ServiceUnavailableException('Your Wrap is taking a little longer. Please try again soon.');
    }
    const snapshot = buildWrap(evidence, now);
    const { error } = await client.from('wrap_snapshots').upsert({
      user_id: userId, snapshot, expires_at: new Date(now.getTime() + (snapshot.unavailableSources.length ? 5 : 60) * 60000).toISOString(), updated_at: now.toISOString(),
    }).abortSignal(AbortSignal.timeout(2000));
    if (error) this.logger.warn('Wrap snapshot cache unavailable');
    return snapshot;
  }

  async deleteSnapshot(authHeader: string): Promise<void> {
    const user = await this.supabase.getCurrentUser(authHeader);
    // An in-flight preparation must not recreate the summary after clearing.
    const preparing = this.pending.get(user.id);
    if (preparing) await preparing.catch(() => undefined);
    const { error } = await this.supabase.getClient().from('wrap_snapshots').delete().eq('user_id', user.id).abortSignal(AbortSignal.timeout(8000));
    if (error) throw new ServiceUnavailableException('Please try again shortly.');
  }
}
