import { Controller, Post, Body, Get, Query, Headers } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBody, ApiQuery } from '@nestjs/swagger';
import { EmbeddingService } from './embedding.service';
import { IsString, IsNotEmpty, IsArray, IsOptional, IsNumber } from 'class-validator';
import { SupabaseService } from '../supabase/supabase.service';

class GenerateEmbeddingDto {
  @IsString()
  @IsNotEmpty()
  text: string;

  @IsOptional()
  @IsString()
  provider?: string;
}

class BatchEmbeddingDto {
  @IsArray()
  @IsString({ each: true })
  texts: string[];

  @IsOptional()
  @IsString()
  provider?: string;
}

class SearchEmbeddingDto {
  @IsArray()
  @IsNumber({}, { each: true })
  queryEmbedding: number[];

  @IsOptional()
  @IsNumber()
  threshold?: number;
}

class HybridSearchDto {
  @IsString()
  @IsNotEmpty()
  query: string;

  @IsOptional()
  @IsString()
  unitId?: string;

  @IsOptional()
  @IsNumber()
  topK?: number;

  @IsOptional()
  @IsNumber()
  threshold?: number;
}

@Controller('embeddings')
@ApiTags('embeddings')
export class EmbeddingController {
  constructor(
    private readonly embeddingService: EmbeddingService,
    private readonly supabaseService: SupabaseService,
  ) {}

  @Post('generate')
  @ApiOperation({ summary: 'Generate embedding for single text' })
  @ApiBody({ type: GenerateEmbeddingDto })
  @ApiResponse({ status: 200, description: 'Embedding generated successfully' })
  async generateEmbedding(
    @Body() generateEmbeddingDto: GenerateEmbeddingDto,
    @Headers('authorization') auth: string,
  ) {
    await this.supabaseService.getCurrentUser(auth);
    const { text, provider = 'azure' } = generateEmbeddingDto;
    
    const embedding = await this.embeddingService.generateEmbedding(text, provider);
    
    return {
      success: true,
      data: {
        embedding,
        dimensions: embedding.length,
        provider,
      },
    };
  }

  @Post('generate-batch')
  @ApiOperation({ summary: 'Generate embeddings for multiple texts' })
  @ApiBody({ type: BatchEmbeddingDto })
  @ApiResponse({ status: 200, description: 'Batch embeddings generated successfully' })
  async generateBatchEmbeddings(
    @Body() batchEmbeddingDto: BatchEmbeddingDto,
    @Headers('authorization') auth: string,
  ) {
    await this.supabaseService.getCurrentUser(auth);
    const { texts, provider = 'azure' } = batchEmbeddingDto;
    
    const embeddings = await this.embeddingService.generateBatchEmbeddings(texts, provider);
    
    return {
      success: true,
      data: {
        embeddings,
        count: embeddings.length,
        dimensions: embeddings[0]?.length || 0,
        provider,
      },
    };
  }

  @Post('search')
  @ApiOperation({ summary: 'Search for similar embeddings' })
  @ApiBody({ type: SearchEmbeddingDto })
  @ApiResponse({ status: 200, description: 'Similar embeddings found' })
  async searchSimilarEmbeddings(@Body() searchEmbeddingDto: SearchEmbeddingDto) {
    const { queryEmbedding, threshold = 0.7 } = searchEmbeddingDto;
    
    const results = await this.embeddingService.searchSimilarEmbeddings(queryEmbedding, threshold);
    
    return {
      success: true,
      data: {
        results,
        count: results.length,
        threshold,
      },
    };
  }

  @Post('hybrid-search')
  @ApiOperation({ summary: 'Hybrid retrieval: vector + FTS + trigram, fused and threshold-gated' })
  @ApiBody({ type: HybridSearchDto })
  @ApiResponse({ status: 200, description: 'Ranked chunks (may be empty when nothing passes the gate)' })
  async hybridSearch(
    @Body() dto: HybridSearchDto,
    @Headers('authorization') auth: string,
  ) {
    // Fail soft by contract: retrieval is an enhancement — the tutor answers
    // from general knowledge when there is no grounded evidence. Never 500.
    try {
      const user = await this.supabaseService.getCurrentUser(auth);
      const results = await this.embeddingService.hybridSearch(
        dto.query,
        user?.id,
        dto.unitId,
        dto.topK,
        dto.threshold,
      );
      return { success: true, data: { results, count: results.length } };
    } catch (e: any) {
      return { success: true, data: { results: [], count: 0, fallback: true, reason: e?.message || 'retrieval unavailable' } };
    }
  }

  @Get('similarity')
  @ApiOperation({ summary: 'Calculate cosine similarity between two embeddings' })
  @ApiQuery({ name: 'embedding1', description: 'First embedding as comma-separated numbers' })
  @ApiQuery({ name: 'embedding2', description: 'Second embedding as comma-separated numbers' })
  @ApiResponse({ status: 200, description: 'Similarity calculated successfully' })
  calculateSimilarity(
    @Query('embedding1') embedding1Str: string,
    @Query('embedding2') embedding2Str: string,
  ) {
    const embedding1 = embedding1Str.split(',').map(Number);
    const embedding2 = embedding2Str.split(',').map(Number);
    
    const similarity = this.embeddingService.calculateCosineSimilarity(embedding1, embedding2);
    
    return {
      success: true,
      data: {
        similarity,
        embedding1Length: embedding1.length,
        embedding2Length: embedding2.length,
      },
    };
  }
}
