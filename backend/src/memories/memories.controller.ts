import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpException,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { SupabaseService } from '../supabase/supabase.service';
import { MemoriesService } from './memories.service';
import { CreateMemoryDto, ListMemoriesQueryDto, UpdateMemoryDto } from './dto';
import { safePublicMessage } from '../common/safe-error';

/**
 * Server-side only: delegates are authorized via Supabase JWT
 * (SupabaseService.getCurrentUser), then fenced by explicit user_id
 * filters (the service-role client bypasses RLS). Nothing here trusts a
 * client-supplied user id.
 *
 * Route order matters: static segments (/export, /quota) are declared
 * BEFORE /:id so Express never treats them as an id.
 */
@ApiTags('memories')
@Controller('memories')
export class MemoriesController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly memories: MemoriesService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List own memories (paginated)' })
  async list(@Query() query: ListMemoriesQueryDto, @Headers('authorization') auth: string) {
    try {
      const user = await this.supabaseService.getCurrentUser(auth);
      const result = await this.memories.listForUser(user.id, query.page, query.limit, query.kind);
      return { success: true, ...result };
    } catch (error) {
      throw new HttpException(
        { success: false, message: safePublicMessage(error, 'Could not load your memories. Please try again.', 'memories:list') },
        error instanceof HttpException ? error.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('export')
  @ApiOperation({ summary: 'NDJSON export of own memories (one fact per line)' })
  async export(@Headers('authorization') auth: string, @Res() res: Response) {
    try {
      const user = await this.supabaseService.getCurrentUser(auth);
      const ndjson = await this.memories.exportNdjson(user.id);
      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="semestra-memories.ndjson"');
      res.status(200).send(ndjson);
    } catch (error) {
      // Response is already the wire — surface only the safe message.
      if ((res as unknown as { headersSent?: boolean }).headersSent) return;
      throw new HttpException(
        { success: false, message: safePublicMessage(error, 'Could not export your memories. Please try again.', 'memories:export') },
        error instanceof HttpException ? error.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('quota')
  @ApiOperation({ summary: 'Storage quota for own documents + embeddings + memories' })
  async quota(@Headers('authorization') auth: string) {
    try {
      const user = await this.supabaseService.getCurrentUser(auth);
      const result = await this.memories.getQuota(user.id);
      return { success: true, data: result };
    } catch (error) {
      throw new HttpException(
        { success: false, message: safePublicMessage(error, 'Storage usage is unavailable right now.', 'memories:quota') },
        error instanceof HttpException ? error.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit one own memory (re-runs PII + dedupe checks)' })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateMemoryDto,
    @Headers('authorization') auth: string,
  ) {
    try {
      const user = await this.supabaseService.getCurrentUser(auth);
      const row = await this.memories.updateMemory(user.id, id, dto);
      return { success: true, data: row };
    } catch (error) {
      throw new HttpException(
        { success: false, message: safePublicMessage(error, 'Could not save your change. Please try again.', 'memories:update') },
        error instanceof HttpException ? error.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Soft-delete one own memory' })
  async remove(@Param('id') id: string, @Headers('authorization') auth: string) {
    try {
      const user = await this.supabaseService.getCurrentUser(auth);
      await this.memories.deleteMemory(user.id, id);
      return { success: true };
    } catch (error) {
      throw new HttpException(
        { success: false, message: safePublicMessage(error, 'Could not delete that memory. Please try again.', 'memories:delete') },
        error instanceof HttpException ? error.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  /** Root DELETE = clear all. The UI confirms in a dialog before calling. */
  @Delete()
  @ApiOperation({ summary: 'Soft-delete ALL own memories' })
  async clear(@Headers('authorization') auth: string) {
    try {
      const user = await this.supabaseService.getCurrentUser(auth);
      const result = await this.memories.clearAll(user.id);
      return { success: true, ...result };
    } catch (error) {
      throw new HttpException(
        { success: false, message: safePublicMessage(error, 'Could not clear your memories. Please try again.', 'memories:clear') },
        error instanceof HttpException ? error.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Post()
  @ApiOperation({ summary: 'Create one memory (the write_memory tool path)' })
  async create(@Body() dto: CreateMemoryDto, @Headers('authorization') auth: string) {
    try {
      const user = await this.supabaseService.getCurrentUser(auth);
      const result = await this.memories.writeMemory(user.id, dto);
      return { success: true, data: result };
    } catch (error) {
      throw new HttpException(
        { success: false, message: safePublicMessage(error, 'Could not save your memory. Please try again.', 'memories:create') },
        error instanceof HttpException ? error.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}
