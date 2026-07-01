import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Ip,
  Logger,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Response } from 'express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { randomUUID } from 'crypto';
import { SupabaseService } from '../supabase/supabase.service';
import { BillingPeriod, getPlanPrice, normalizePlanId, PLAN_CATALOG } from './subscription.constants';
import { ConsumeAiCreditDto, CreateCheckoutDto, FeatureCheckDto, StartTrialDto } from './dto';
import { PesapalService } from './pesapal.service';
import { SubscriptionManagerService } from './subscription-manager.service';

@ApiTags('subscriptions')
@Controller('subscriptions')
export class SubscriptionsController {
  private readonly logger = new Logger(SubscriptionsController.name);

  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly subscriptionManager: SubscriptionManagerService,
    private readonly pesapal: PesapalService,
  ) {}

  @Get('plans')
  @ApiOperation({ summary: 'Return server-owned subscription pricing and features' })
  getPlans() {
    return { success: true, plans: PLAN_CATALOG };
  }

  @Get('me')
  async me(@Headers('authorization') auth: string) {
    const user = await this.supabaseService.getCurrentUser(auth);
    const subscription = await this.subscriptionManager.getCurrentPlan(user.id);
    return { success: true, subscription };
  }

  @Throttle({ default: { limit: 3, ttl: 60000 } })
  @Post('trial/start')
  async startTrial(
    @Body() dto: StartTrialDto,
    @Headers('authorization') auth: string,
    @Headers('user-agent') userAgent: string,
    @Ip() ip: string,
  ) {
    const user = await this.supabaseService.getCurrentUser(auth);
    const result = await this.subscriptionManager.startPremiumTrialIfEligible(user.id, {
      ip,
      userAgent,
      deviceHash: dto.device_hash,
    });
    return { success: true, trial: result };
  }

  @Post('feature/check')
  async canUseFeature(@Body() dto: FeatureCheckDto, @Headers('authorization') auth: string) {
    const user = await this.supabaseService.getCurrentUser(auth);
    const result = await this.subscriptionManager.canUseFeature(user.id, dto.feature_key);
    return { success: true, ...result };
  }

  @Post('usage/consume')
  async consumeAiCredit(@Body() dto: ConsumeAiCreditDto, @Headers('authorization') auth: string) {
    const user = await this.supabaseService.getCurrentUser(auth);
    const usage = await this.subscriptionManager.consumeAiCredit(user.id, dto.action);
    return { success: true, usage };
  }

  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('checkout')
  async createCheckout(@Body() dto: CreateCheckoutDto, @Headers('authorization') auth: string) {
    const user = await this.supabaseService.getCurrentUser(auth);
    const planId = normalizePlanId(dto.plan_id);
    const billingPeriod = dto.billing_period as BillingPeriod;
    const amount = getPlanPrice(planId, billingPeriod);

    if (planId === 'free' || amount <= 0) {
      throw new BadRequestException('Free plan does not require checkout');
    }

    const merchantReference = `semestra-${planId}-${billingPeriod}-${randomUUID()}`;
    const supabase = this.supabaseService.getClient();

    const { data: userProfile } = await supabase
      .from('users')
      .select('email, phone')
      .eq('id', user.id)
      .maybeSingle();

    const order = await this.pesapal.submitOrder({
      merchantReference,
      planId,
      billingPeriod,
      userEmail: user.email || userProfile?.email,
      userPhone: userProfile?.phone,
    });

    const { data: transaction, error } = await supabase
      .from('payment_transactions')
      .insert({
        id: randomUUID(),
        user_id: user.id,
        provider: 'pesapal',
        merchant_reference: merchantReference,
        order_tracking_id: order.orderTrackingId,
        amount_kes: amount,
        currency: process.env.PESAPAL_CURRENCY || 'KES',
        plan_id: planId,
        billing_period: billingPeriod,
        status: 'pending',
        checkout_url: order.redirectUrl,
      })
      .select('*')
      .single();

    if (error) throw error;

    return {
      success: true,
      checkout: {
        transaction_id: transaction.id,
        merchant_reference: merchantReference,
        order_tracking_id: order.orderTrackingId,
        redirect_url: order.redirectUrl,
      },
    };
  }

  @Get('pesapal/callback')
  async callback(@Query() query: Record<string, string>, @Res() res: Response) {
    const orderTrackingId = query.OrderTrackingId || query.orderTrackingId;

    if (!orderTrackingId) {
      return res.redirect('semestra://pricing?status=error&reason=missing_id');
    }

    const supabase = this.supabaseService.getClient();

    const { data: transaction } = await supabase
      .from('payment_transactions')
      .select('*')
      .eq('order_tracking_id', orderTrackingId)
      .maybeSingle();

    if (!transaction) {
      return res.redirect('semestra://pricing?status=error&reason=not_found');
    }

    if (transaction.status === 'completed' && transaction.processed_at) {
      return res.redirect('semestra://pricing?status=activated');
    }

    const status = await this.pesapal.getTransactionStatus(orderTrackingId);
    const providerStatus = status?.payment_status_description || status?.status || status?.payment_status;
    const providerTransactionId = status?.confirmation_code || status?.payment_account || orderTrackingId;
    const isComplete = this.pesapal.isCompletedStatus(providerStatus);

    // Save the raw Pesapal response for audit trail
    await supabase
      .from('payment_transactions')
      .update({ raw_callback_json: JSON.stringify(status) })
      .eq('id', transaction.id);

    if (isComplete) {
      const { data: updated } = await supabase
        .from('payment_transactions')
        .update({
          status: 'completed',
          provider_status: providerStatus || null,
          processed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', transaction.id)
        .neq('status', 'completed')
        .select('*')
        .maybeSingle();

      if (updated) {
        await this.subscriptionManager.activatePaidSubscription({
          userId: transaction.user_id,
          planId: transaction.plan_id,
          billingPeriod: transaction.billing_period,
          paymentTransactionId: transaction.id,
          providerTransactionId,
        });
      }
    } else {
      await supabase
        .from('payment_transactions')
        .update({
          status: 'failed',
          provider_status: providerStatus || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', transaction.id);
    }

    const statusParam = isComplete ? 'success' : 'failed';
    return res.redirect(`semestra://pricing?status=${statusParam}&tracking=${orderTrackingId}`);
  }
}
