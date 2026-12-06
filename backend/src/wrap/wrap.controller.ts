import { Controller, Delete, Get, Headers, Header, Post, Query, Res, BadRequestException } from '@nestjs/common';
import { Response } from 'express';
import { Throttle } from '@nestjs/throttler';
import { WrapService } from './wrap.service';
import { renderWrapPng } from './wrap-image';

@Controller('wrap/2026')
export class WrapController {
  constructor(private readonly wrap: WrapService) {}

  @Get()
  @Header('Cache-Control', 'private, no-store')
  async get(@Headers('authorization') auth: string, @Query('version') version?: string) {
    const snapshot = await this.wrap.getSnapshot(auth);
    if (version === '2') return snapshot;
    // Existing released clients accept only four source types/version 1.
    // Keep them usable while the new web/native client rolls out.
    const facts = snapshot.facts.filter((fact) => fact.id !== 'appTime');
    return { ...snapshot, version: 1, facts,
      cards: snapshot.cards.filter((card) => card.id !== 'appTime'),
      unavailableSources: snapshot.unavailableSources.filter((source) => source !== 'appTime') };
  }

  @Post('share')
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Header('Cache-Control', 'private, no-store')
  async share(@Headers('authorization') auth: string, @Query('format') format: string, @Res() res: Response) {
    if (format && format !== 'square' && format !== 'portrait') throw new BadRequestException('Choose portrait or square.');
    const snapshot = await this.wrap.getSnapshot(auth);
    const image = await renderWrapPng(snapshot, format === 'square');
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', 'attachment; filename="semestra-wrap-2026.png"');
    res.send(image);
  }

  @Delete()
  @Header('Cache-Control', 'private, no-store')
  async remove(@Headers('authorization') auth: string) {
    await this.wrap.deleteSnapshot(auth);
    return { success: true };
  }
}
