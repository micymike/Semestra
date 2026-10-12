import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  BadRequestException,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import { PaymentService } from './payment.service';
import { PesapalService } from './pesapal.service';
import { SupabaseService } from '../supabase/supabase.service';
import { Response } from 'express';

@Controller('payment')
export class PaymentController {
  private readonly logger = new Logger(PaymentController.name);

  constructor(
    private readonly paymentService: PaymentService,
    private readonly pesapalService: PesapalService,
    private readonly supabase: SupabaseService,
    private readonly configService: ConfigService,
  ) {}

  @Get('entitlements')
  async getEntitlements(@Headers() headers: Record<string, string>) {
    const user = await this.supabase.getCurrentUser(headers['authorization']);
    const entitlement = await this.paymentService.getEntitlements(user.id);
    return entitlement ?? { tier: 'free', is_active: false };
  }

  @Get('plans')
  async getPlans() {
    return this.pesapalService.getAllPlans();
  }

  @Post('pesapal/initiate')
  @HttpCode(200)
  async initiatePesapalPayment(
    @Headers() headers: Record<string, string>,
    @Body() body: { planId: string },
  ) {
    if (!body?.planId || !this.pesapalService.getPlan(body.planId)) {
      throw new BadRequestException('Invalid plan selected.');
    }

    const user = await this.supabase.getCurrentUser(headers['authorization']);
    const client = this.supabase.getClient();

    const { data: userData } = await client
      .from('users')
      .select('email, full_name, phone')
      .eq('id', user.id)
      .single();

    const order = await this.pesapalService.initiatePayment(body.planId, {
      id: user.id,
      email: userData?.email ?? user.email ?? '',
      fullName: userData?.full_name ?? '',
      phone: userData?.phone ?? '',
    });

    const { error } = await client.from('pesapal_orders').upsert({
      order_tracking_id: order.orderTrackingId,
      merchant_reference: order.merchantReference,
      user_id: user.id,
      plan_id: body.planId,
      status: 'PENDING',
      created_at: new Date().toISOString(),
    });

    if (error) {
      this.logger.error(`Failed to store Pesapal order for user ${user.id}`, error);
      throw new Error('Failed to create order. Please try again.');
    }

    return order;
  }

  @Get('pesapal/callback')
  async pesapalCallback(
    @Query('OrderTrackingId') orderTrackingId: string,
    @Query('OrderMerchantReference') merchantReference: string,
    @Res() res: Response,
  ) {
    try {
      const status = await this.pesapalService.getTransactionStatus(orderTrackingId);
      await this.processPaymentResult(status, merchantReference);

      const appUrl = this.configService.get<string>('APP_URL', 'https://semestra.co.ke');
      res.redirect(`${appUrl}/pricing?status=${status.paymentStatus}`);
    } catch (error) {
      this.logger.error('Pesapal callback error', error);
      res.redirect(`${this.configService.get<string>('APP_URL', 'https://semestra.co.ke')}/pricing?status=error`);
    }
  }

  @Get('pesapal/ipn')
  async pesapalIpnGet(
    @Query('OrderTrackingId') orderTrackingId: string,
    @Query('OrderMerchantReference') merchantReference: string,
    @Query('OrderNotificationType') notificationType: string,
    @Res() res: Response,
  ) {
    try {
      const status = await this.pesapalService.getTransactionStatus(orderTrackingId);
      await this.processPaymentResult(status, merchantReference);
      res.json({
        orderNotificationType: notificationType ?? 'IPNCHANGE',
        orderTrackingId,
        orderMerchantReference: merchantReference ?? '',
        status: 200,
      });
    } catch (error) {
      this.logger.error('Pesapal IPN GET error', error);
      res.json({ status: 500 });
    }
  }

  @Post('pesapal/ipn')
  @HttpCode(200)
  async pesapalIpn(@Body() body: any) {
    try {
      const { orderTrackingId, orderMerchantReference, orderNotificationType } = this.pesapalService.parseIpnCallback(body);
      const status = await this.pesapalService.getTransactionStatus(orderTrackingId);
      await this.processPaymentResult(status, orderMerchantReference);

      return {
        orderNotificationType: orderNotificationType ?? 'IPNCHANGE',
        orderTrackingId,
        orderMerchantReference: orderMerchantReference ?? '',
        status: 200,
      };
    } catch (error) {
      this.logger.error('Pesapal IPN error', error);
      return { status: 500 };
    }
  }

  private async processPaymentResult(
    status: any,
    merchantReference: string,
  ) {
    const client = this.supabase.getClient();

    if (status.paymentStatus !== 'COMPLETED') {
      if (merchantReference) {
        await client.from('pesapal_orders')
          .update({ status: status.paymentStatus ?? 'FAILED', updated_at: new Date().toISOString() })
          .eq('merchant_reference', merchantReference);
      }
      return;
    }

    const { data: order, error: lookupError } = await client
      .from('pesapal_orders')
      .select('user_id, plan_id, status')
      .eq('merchant_reference', merchantReference)
      .single();

    if (lookupError || !order) {
      this.logger.error(`Could not find pesapal order: ${merchantReference}`, lookupError);
      return;
    }

    if (order.status === 'COMPLETED') return;

    const plan = this.pesapalService.getPlan(order.plan_id);
    if (!plan) {
      this.logger.error(`Invalid plan ${order.plan_id} for order ${merchantReference}`);
      return;
    }

    await this.paymentService.grantEntitlement(
      order.user_id,
      plan.tier,
      plan.durationMonths,
      order.plan_id,
    );

    const { error: updateError } = await client.from('pesapal_orders')
      .update({ status: 'COMPLETED', updated_at: new Date().toISOString() })
      .eq('merchant_reference', merchantReference);

    if (updateError) {
      this.logger.error(`Granted entitlement but failed to update order status for ${merchantReference}`, updateError);
    }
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

  @Get('usage')
  async getUsage(@Headers() headers: Record<string, string>) {
    const user = await this.supabase.getCurrentUser(headers['authorization']);
    return this.paymentService.getUsageCounters(user.id);
  }
}
