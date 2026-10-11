import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { IsIn, IsString } from 'class-validator';
import { PaymentService } from './payment.service';
import { SupabaseService } from '../supabase/supabase.service';

const VALID_COUNTER_TYPES = [
  'ai_messages',
  'flashcard_decks',
  'vault_queries',
  'note_summaries',
  'image_attachments',
  'mock_exams',
  'deep_thinking',
  'guided_learning',
  'podcast_episodes',
];

export class IncrementUsageDto {
  @IsString()
  counterType!: string;

  @IsIn(VALID_COUNTER_TYPES)
  counterTypeValid!: string;
}

export class VerifyPurchaseDto {
  @IsString()
  productIdentifier!: string;
}

@Controller('payment')
export class PaymentController {
  constructor(
    private readonly paymentService: PaymentService,
    private readonly supabase: SupabaseService,
  ) {}

  @Get('entitlements')
  async getEntitlements(@Headers() headers: Record<string, string>) {
    const user = await this.supabase.getCurrentUser(headers['authorization']);
    const entitlement = await this.paymentService.getEntitlements(user.id);
    return entitlement ?? { tier: 'free', is_active: false };
  }

  @Post('entitlements/sync')
  @HttpCode(200)
  async syncEntitlements(@Headers() headers: Record<string, string>) {
    const user = await this.supabase.getCurrentUser(headers['authorization']);
    return this.paymentService.syncEntitlementsFromRevenueCat(user.id);
  }

  @Post('verify')
  @HttpCode(200)
  async verifyPurchase(
    @Headers() headers: Record<string, string>,
    @Body() dto: VerifyPurchaseDto,
  ) {
    const user = await this.supabase.getCurrentUser(headers['authorization']);
    return this.paymentService.verifyPurchase(user.id, dto.productIdentifier);
  }

  @Post('webhook')
  @HttpCode(200)
  async handleWebhook(@Body() body: any) {
    await this.paymentService.handleGooglePlayWebhook(body);
    return { received: true };
  }

  @Get('usage')
  async getUsage(@Headers() headers: Record<string, string>) {
    const user = await this.supabase.getCurrentUser(headers['authorization']);
    return this.paymentService.getUsageCounters(user.id);
  }

  @Post('usage/increment')
  @HttpCode(200)
  async incrementUsage(
    @Headers() headers: Record<string, string>,
    @Body() body: { counterType: string },
  ) {
    const user = await this.supabase.getCurrentUser(headers['authorization']);
    return this.paymentService.incrementUsage(user.id, body.counterType);
  }

  @Post('usage/check')
  @HttpCode(200)
  async checkUsage(
    @Headers() headers: Record<string, string>,
    @Body() body: { counterType: string; limit: number },
  ) {
    const user = await this.supabase.getCurrentUser(headers['authorization']);
    return this.paymentService.checkUsageLimit(user.id, body.counterType, body.limit);
  }
}