import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { IsString } from 'class-validator';
import { ConfigService } from '@nestjs/config';
import { PaymentService } from './payment.service';
import { PesapalService } from './pesapal.service';
import { SupabaseService } from '../supabase/supabase.service';
import { Response } from 'express';

@Controller('payment')
export class PaymentController {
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
      console.error('Failed to store Pesapal order:', error);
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
      console.error('Pesapal callback error:', error);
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
      console.error('Pesapal IPN GET error:', error);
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
      console.error('Pesapal IPN error:', error);
      return { status: 500 };
    }
  }

  private async processPaymentResult(
    status: any,
    merchantReference: string,
  ) {
    if (status.paymentStatus !== 'COMPLETED') return;

    const client = this.supabase.getClient();

    const { data: order, error: lookupError } = await client
      .from('pesapal_orders')
      .select('user_id, plan_id')
      .eq('merchant_reference', merchantReference)
      .single();

    if (lookupError || !order) {
      console.error('Could not find pesapal order:', merchantReference, lookupError);
      return;
    }

    const plan = this.pesapalService.getPlan(order.plan_id);
    if (!plan) return;

    await this.paymentService.grantEntitlement(
      order.user_id,
      plan.tier,
      plan.durationMonths,
      order.plan_id,
    );

    await client.from('pesapal_orders')
      .update({ status: 'COMPLETED', updated_at: new Date().toISOString() })
      .eq('merchant_reference', merchantReference);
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
