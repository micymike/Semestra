import { Injectable, OnModuleDestroy, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { REDIS_KEYS, REDIS_TTL } from './redis.constants';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private readonly client: Redis;
  private isConnected = false;

  constructor(private configService: ConfigService) {
    const host = this.configService.get<string>('REDIS_HOST', '127.0.0.1');
    const port = this.configService.get<number>('REDIS_PORT', 6379);
    const db = this.configService.get<number>('REDIS_DB', 0);

    this.client = new Redis({
      host,
      port,
      db,
      retryStrategy: (times) => {
        if (times > 3) {
          this.logger.error('Redis connection failed after 3 retries');
          return null;
        }
        return Math.min(times * 100, 3000);
      },
      maxRetriesPerRequest: 3,
    });

    this.client.on('connect', () => {
      this.isConnected = true;
      this.logger.log('Redis connected');
    });

    this.client.on('error', (err) => {
      this.isConnected = false;
      this.logger.error(`Redis error: ${err.message}`);
    });
  }

  async onModuleDestroy() {
    await this.client.quit();
  }

  isReady(): boolean {
    return this.isConnected;
  }

  /** Coordination must fail closed; unlike cache helpers it cannot ignore outages. */
  getCoordinationClient(): Redis {
    if (this.client.status !== 'ready') throw new Error('Redis coordination unavailable');
    return this.client;
  }

  // Basic operations
  async get<T>(key: string): Promise<T | null> {
    if (!this.isConnected) return null;
    try {
      const data = await this.client.get(key);
      return data ? JSON.parse(data) : null;
    } catch (error) {
      this.logger.error(`Redis GET error for key ${key}: ${error.message}`);
      return null;
    }
  }

  async set(key: string, value: any, ttlSeconds?: number): Promise<void> {
    if (!this.isConnected) return;
    try {
      const serialized = JSON.stringify(value);
      if (ttlSeconds) {
        await this.client.setex(key, ttlSeconds, serialized);
      } else {
        await this.client.set(key, serialized);
      }
    } catch (error) {
      this.logger.error(`Redis SET error for key ${key}: ${error.message}`);
    }
  }

  async del(key: string): Promise<void> {
    if (!this.isConnected) return;
    try {
      await this.client.del(key);
    } catch (error) {
      this.logger.error(`Redis DEL error for key ${key}: ${error.message}`);
    }
  }

  async delPattern(pattern: string): Promise<void> {
    if (!this.isConnected) return;
    try {
      let cursor = '0';
      do {
        const [nextCursor, keys] = await this.client.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
        cursor = nextCursor;
        if (keys.length > 0) {
          await this.client.del(...keys);
        }
      } while (cursor !== '0');
    } catch (error) {
      this.logger.error(`Redis DEL pattern error for ${pattern}: ${error.message}`);
    }
  }

  // Embedding-specific methods
  async getEmbedding(textHash: string): Promise<number[] | null> {
    return this.get<number[]>(`${REDIS_KEYS.EMBEDDING}:${textHash}`);
  }

  async setEmbedding(textHash: string, embedding: number[]): Promise<void> {
    await this.set(
      `${REDIS_KEYS.EMBEDDING}:${textHash}`,
      embedding,
      REDIS_TTL.EMBEDDING,
    );
  }

  async getFileEmbedding(fileHash: string): Promise<number[] | null> {
    return this.get<number[]>(`${REDIS_KEYS.FILE_EMBEDDING}:${fileHash}`);
  }

  async setFileEmbedding(fileHash: string, embedding: number[]): Promise<void> {
    await this.set(
      `${REDIS_KEYS.FILE_EMBEDDING}:${fileHash}`,
      embedding,
      REDIS_TTL.FILE_EMBEDDING,
    );
  }

  // Rate limiting
  async incrementRateLimit(identifier: string): Promise<number> {
    if (!this.isConnected) return 1;
    try {
      const key = `${REDIS_KEYS.RATE_LIMIT}:${identifier}`;
      const current = await this.client.incr(key);
      if (current === 1) {
        await this.client.expire(key, REDIS_TTL.RATE_LIMIT);
      }
      return current;
    } catch (error) {
      this.logger.error(`Redis INCR error: ${error.message}`);
      return 1;
    }
  }

  /** Daily counters (UTC date baked into the key; 48h TTL as a backstop). */
  async incrementDailyCount(identifier: string): Promise<number> {
    if (!this.isConnected) return 1;
    try {
      const day = new Date().toISOString().slice(0, 10);
      const key = `${REDIS_KEYS.RATE_LIMIT}:${identifier}:${day}`;
      const current = await this.client.incr(key);
      if (current === 1) {
        await this.client.expire(key, 60 * 60 * 48);
      }
      return current;
    } catch (error) {
      this.logger.error(`Redis INCR error: ${error.message}`);
      return 1;
    }
  }

  async getDailyCount(identifier: string): Promise<number> {
    if (!this.isConnected) return 0;
    try {
      const day = new Date().toISOString().slice(0, 10);
      const count = await this.client.get(`${REDIS_KEYS.RATE_LIMIT}:${identifier}:${day}`);
      return Number(count) || 0;
    } catch {
      return 0;
    }
  }

  async getRateLimitCount(identifier: string): Promise<number> {
    if (!this.isConnected) return 0;
    try {
      const count = await this.client.get(`${REDIS_KEYS.RATE_LIMIT}:${identifier}`);
      return count ? parseInt(count, 10) : 0;
    } catch (error) {
      return 0;
    }
  }
}
