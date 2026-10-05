import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SupabaseService } from '../supabase/supabase.service';

@Injectable()
export class EmbeddingService {
  private readonly logger = new Logger(EmbeddingService.name);
  private readonly azureKey: string;
  private readonly azureEndpoint: string;
  private readonly azureDeployment: string;

  constructor(
    private configService: ConfigService,
    private supabaseService: SupabaseService,
  ) {
    this.azureKey = this.configService.get<string>('AZURE_EMBEDDING_API_KEY') ?? '';
    this.azureEndpoint = this.configService.get<string>('AZURE_EMBEDDING_ENDPOINT') ?? '';
    this.azureDeployment = this.configService.get<string>('AZURE_EMBEDDING_DEPLOYMENT') ?? 'text-embedding-3-small';

    // Surface missing config at boot rather than as an opaque 500 per request.
    // deploy/setup-vps.sh seeds .env from deploy/.env.example, which ships these
    // as placeholders — so a server can come up "healthy" but unable to embed.
    if (!this.isConfigured()) {
      this.logger.error(
        'Azure embeddings are NOT configured (AZURE_EMBEDDING_API_KEY / AZURE_EMBEDDING_ENDPOINT). ' +
          'Vector search and document embedding will fail until these are set. ' +
          `Current endpoint: ${this.azureEndpoint || '(unset)'}`,
      );
    } else {
      this.logger.log(
        `Azure embeddings ready — deployment "${this.azureDeployment}" at ${this.azureEndpoint}`,
      );
    }
  }

  private isConfigured(): boolean {
    return Boolean(this.azureKey && this.azureEndpoint);
  }

  async generateEmbedding(text: string, _provider: string = 'azure'): Promise<number[]> {
    if (!this.isConfigured()) {
      // Config detail belongs in the boot log (see constructor), not in a
      // response a student may see.
      throw new BadRequestException(
        'Document AI is not configured on the server yet. Please contact support.',
      );
    }

    // Azure S0 rate-limits bursts (429 RateLimitReached) and tells us how long
    // to wait ("Please retry after 30 seconds"). Honoring that here keeps bulk
    // embedding jobs from dying mid-file — a single 429 used to reject the whole
    // Promise.all batch and strand the file as permanently partial.
    const MAX_ATTEMPTS = 3;
    let lastMessage = '';
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        // Must be awaited. Returning the promise instead would let a rejection
        // escape this catch, and Nest would report a bare "Internal server error"
        // with the actual Azure failure discarded.
        return await this.generateAzureEmbedding(text);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        lastMessage = message;
        const isRateLimit = /\b429\b|RateLimit/i.test(message);
        if (!isRateLimit || attempt === MAX_ATTEMPTS) break;

        const retryAfter = message.match(/retry after (\d+) seconds/i);
        const waitMs = retryAfter
          ? parseInt(retryAfter[1], 10) * 1000 + 1000 + Math.floor(Math.random() * 2000)
          : attempt * 15_000 + Math.floor(Math.random() * 5_000);
        this.logger.warn(
          `Embeddings rate-limited (429) — retry ${attempt}/${MAX_ATTEMPTS - 1} in ${Math.round(waitMs / 1000)}s`,
        );
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }
    }
    // Full Azure detail stays in this log line only — the response gets a
    // friendly message (raw Azure bodies include endpoint/key hints).
    this.logger.error(`Embedding generation failed: ${lastMessage}`);
    throw new BadRequestException(
      'The AI service could not process this request right now. Please try again in a moment.',
    );
  }

  private async generateAzureEmbedding(text: string): Promise<number[]> {
    if (!this.azureKey || !this.azureEndpoint) throw new Error('Azure embedding configuration is incomplete');
    const startTime = Date.now();

    const response = await fetch(`${this.azureEndpoint.replace(/\/$/, '')}/embeddings`, {
      method: 'POST',
      headers: {
        'api-key': this.azureKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: this.azureDeployment,
        input: text,
        // Schema + search RPCs are built around vector(384). text-embedding-3
        // defaults to 1536 unless dimensions is requested.
        dimensions: 384,
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Azure embeddings ${response.status}: ${body}`);
    }

    const json = await response.json();
    const embedding = json.data[0].embedding as number[];

    // Log usage
    const latencyMs = Date.now() - startTime;
    const inputTokens = json?.usage?.prompt_tokens || Math.ceil(text.length / 4);
    const totalTokens = json?.usage?.total_tokens || inputTokens;
    const costKes = ((totalTokens / 1_000_000) * 0.14 * 150);
    this.logUsage('embedding', 'azure', this.azureDeployment, inputTokens, 0, totalTokens, latencyMs, true, costKes).catch(() => {});

    return embedding;
  }

  private async logUsage(
    feature: string,
    provider: string,
    model: string,
    inputTokens: number,
    outputTokens: number,
    totalTokens: number,
    latencyMs: number,
    success: boolean,
    estimatedCostKes: number,
  ): Promise<void> {
    try {
      const client = this.supabaseService.getClient();
      await client.from('ai_usage_logs').insert({
        user_id: null,
        user_email: null,
        feature,
        model: model || null,
        provider: provider || null,
        input_tokens: inputTokens || 0,
        output_tokens: outputTokens || 0,
        total_tokens: totalTokens || 0,
        latency_ms: latencyMs || 0,
        success,
        fallback_used: false,
        estimated_cost_kes: estimatedCostKes || 0,
      });
    } catch (err) {
      this.logger.debug(`logUsage failed (non-critical): ${err}`);
    }
  }

  async generateBatchEmbeddings(texts: string[], provider: string = 'azure'): Promise<number[][]> {
    const embeddings: number[][] = [];
    const batchSize = 10;

    for (let i = 0; i < texts.length; i += batchSize) {
      const batch = texts.slice(i, i + batchSize);
      const batchPromises = batch.map(text => this.generateEmbedding(text, provider));
      const batchEmbeddings = await Promise.all(batchPromises);
      embeddings.push(...batchEmbeddings);

      if (i + batchSize < texts.length) {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }

    return embeddings;
  }

  calculateCosineSimilarity(embedding1: number[], embedding2: number[]): number {
    if (embedding1.length !== embedding2.length) {
      throw new Error('Embeddings must have the same length');
    }

    let dotProduct = 0;
    let norm1 = 0;
    let norm2 = 0;

    for (let i = 0; i < embedding1.length; i++) {
      dotProduct += embedding1[i] * embedding2[i];
      norm1 += embedding1[i] * embedding1[i];
      norm2 += embedding2[i] * embedding2[i];
    }

    return dotProduct / (Math.sqrt(norm1) * Math.sqrt(norm2));
  }

  async searchSimilarEmbeddings(queryEmbedding: number[], threshold: number = 0.7): Promise<any[]> {
    return [];
  }
}
