import { Body, Controller, Get, Headers, Post, Query, Sse } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Observable, map } from 'rxjs';
import { SupabaseService } from '../supabase/supabase.service';
import { RedisService } from '../common/redis/redis.service';
import { REDIS_KEYS } from '../common/redis/redis.constants';
import { AiGatewayService } from './ai-gateway.service';
import { YouTubeSearchService } from './youtube-search.service';
import { EssayResearchService } from './essay-research.service';
import { AttachmentRagService } from './attachment-rag.service';
import { AiCompleteDto, EssayResearchDto } from './dto';

@ApiTags('ai')
@Controller('ai')
export class AiController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly aiGateway: AiGatewayService,
    private readonly youtubeSearch: YouTubeSearchService,
    private readonly essayResearch: EssayResearchService,
    private readonly redis: RedisService,
    private readonly attachmentRag: AttachmentRagService,
  ) {}

  @Post('complete')
  @ApiOperation({ summary: 'Authenticated Azure AI completion gateway' })
  async complete(@Body() dto: AiCompleteDto, @Headers('authorization') auth: string) {
    const user = await this.supabaseService.getCurrentUser(auth);
    const response = await this.aiGateway.complete({
      userId: user.id,
      messages: dto.messages,
      action: 'ai_chat',
      feature: dto.intent,
      options: dto.options,
      model: dto.model,
      imageRefs: dto.imageRefs,
    });

    return { success: true, response };
  }

  @Post('essay-research')
  @ApiOperation({ summary: 'Find source candidates for an essay topic' })
  async researchEssay(@Body() dto: EssayResearchDto, @Headers('authorization') auth: string) {
    const user = await this.supabaseService.getCurrentUser(auth);
    const sources = await this.essayResearch.findSources(user.id, dto.topic, dto.maxSources);
    return { success: true, sources };
  }

  @Post('quiz-complete')
  @ApiOperation({ summary: 'Authenticated Azure quiz generation gateway' })
  async quizComplete(@Body() dto: AiCompleteDto, @Headers('authorization') auth: string) {
    const user = await this.supabaseService.getCurrentUser(auth);
    const response = await this.aiGateway.complete({
      userId: user.id,
      messages: dto.messages,
      action: 'quiz_generator',
      options: dto.options,
    });

    return { success: true, response };
  }

  @Post('complete-stream')
  @ApiOperation({ summary: 'Streaming AI chat completion (SSE) — Groq primary, Azure fallback' })
  @Sse('complete-stream')
  chatStream(@Body() dto: AiCompleteDto, @Headers('authorization') auth: string): Observable<{ data: string }> {
    return new Observable((observer) => {
      this.supabaseService.getCurrentUser(auth)
        .then((user) => {
          const stream$ = this.aiGateway.completeStream({
            userId: user.id,
            messages: dto.messages,
            feature: dto.intent,
            model: dto.model,
            imageRefs: dto.imageRefs,
            options: {
              temperature: dto.options?.temperature,
              maxTokens: dto.options?.maxTokens,
            },
          });

          stream$.subscribe({
            next: (chunk) => observer.next({ data: JSON.stringify(chunk) }),
            error: (err) => observer.error(err),
            complete: () => observer.complete(),
          });
        })
        .catch((err) => observer.error(err));
    });
  }

  @Post('essay')
  @ApiOperation({ summary: 'Streaming essay generation (SSE)' })
  @Sse('essay')
  essayStream(@Body() dto: AiCompleteDto, @Headers('authorization') auth: string): Observable<{ data: string }> {
    return new Observable((observer) => {
      this.supabaseService.getCurrentUser(auth)
        .then((user) => {
          const essayPages = dto.essayOptions?.pages ?? 5;
          const maxTokens = Math.min(essayPages * 2000, 16000);

          const stream$ = this.aiGateway.completeEssay({
            userId: user.id,
            messages: dto.messages,
            options: {
              temperature: dto.options?.temperature ?? 0.65,
              maxTokens,
            },
          });

          stream$.subscribe({
            next: (chunk) => observer.next({ data: JSON.stringify(chunk) }),
            error: (err) => observer.error(err),
            complete: () => observer.complete(),
          });
        })
        .catch((err) => observer.error(err));
    });
  }

  @Post('clear-cache')
  @ApiOperation({ summary: 'Clear AI response cache' })
  async clearCache(@Headers('authorization') auth: string) {
    await this.supabaseService.getCurrentUser(auth);
    await this.redis.delPattern(REDIS_KEYS.AI_RESPONSE + ':*');
    return { success: true, message: 'AI cache cleared' };
  }

  @Get('youtube-search')
  @ApiOperation({ summary: 'Search YouTube for educational videos' })
  async searchYouTube(@Query('q') query: string, @Query('max') max?: string) {
    const maxResults = Math.min(parseInt(max || '5') || 5, 10);
    const result = await this.youtubeSearch.search(query, maxResults);
    return { success: true, ...result };
  }

  @Post('suggest-videos')
  @ApiOperation({ summary: 'LLM judges if videos are needed and searches YouTube' })
  async suggestVideos(@Body('question') question: string) {
    const videos = await this.youtubeSearch.judgeAndSearch(question || '');
    return { success: true, videos };
  }

  @Post('attachments')
  @ApiOperation({ summary: 'Create a persistent reference attachment (chunk + embed) for a conversation' })
  async createAttachment(
    @Body('conversationId') conversationId: string | null,
    @Body('name') name: string,
    @Body('text') text: string,
    @Headers('authorization') auth: string,
  ) {
    const user = await this.supabaseService.getCurrentUser(auth);
    const attachment = await this.attachmentRag.createAttachment({
      userId: user.id,
      conversationId: conversationId || null,
      name: name || 'Attached document',
      text: text || '',
    });
    return { success: true, attachment };
  }

  @Post('attachments/retrieve')
  @ApiOperation({ summary: 'Hybrid + rerank retrieval over a conversation attachment' })
  async retrieveFromAttachments(
    @Body('attachmentIds') attachmentIds: string[],
    @Body('query') query: string,
    @Body('chatContext') chatContext: string | null,
    @Body('topK') topK: number,
    @Headers('authorization') auth: string,
  ) {
    const user = await this.supabaseService.getCurrentUser(auth);
    const passages = await this.attachmentRag.retrieve({
      userId: user.id,
      attachmentIds: Array.isArray(attachmentIds) ? attachmentIds : [],
      query: query || '',
      chatContext: chatContext || null,
      topK,
    });
    return { success: true, passages };
  }

  @Get('attachments/chunk-context')
  @ApiOperation({ summary: 'Fetch a cited attachment chunk plus its neighbors (in-context citation preview)' })
  async getChunkContext(
    @Query('attachmentId') attachmentId: string,
    @Query('from') from: string,
    @Query('to') to: string,
    @Headers('authorization') auth: string,
  ) {
    const user = await this.supabaseService.getCurrentUser(auth);
    const chunks = await this.attachmentRag.chunkContext(
      user.id,
      attachmentId || '',
      Number(from) || 0,
      Number(to) || 0,
    );
    return { success: true, chunks };
  }
}
