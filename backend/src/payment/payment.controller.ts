import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  HttpException,
  HttpStatus,
  NotFoundException,
  BadRequestException,
  ServiceUnavailableException,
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

  /** Public: lets the paywall know whether purchases are currently possible. */
  @Get('status')
  async getPaymentStatus() {
    return { paymentsEnabled: await this.paymentService.paymentsEnabled() };
  }

  private async requireSuperAdmin(authHeader?: string) {
    const user = await this.supabase.getCurrentUser(authHeader);
    if (!(await this.paymentService.isSuperAdmin(user.id))) {
      throw new ForbiddenException('Super admin only');
    }
    return user;
  }

  @Get('admin/settings')
  async getAdminSettings(@Headers() headers: Record<string, string>) {
    await this.requireSuperAdmin(headers['authorization']);
    try {
      return { paymentsEnabled: await this.paymentService.paymentsEnabledStrict() };
    } catch (error: any) {
      throw new HttpException(
        error?.message ?? 'Failed to read payment settings',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Post('admin/settings')
  @HttpCode(200)
  async updateAdminSettings(
    @Headers() headers: Record<string, string>,
    @Body() body: { paymentsEnabled?: boolean },
  ) {
    await this.requireSuperAdmin(headers['authorization']);

    if (typeof body?.paymentsEnabled !== 'boolean') {
      throw new BadRequestException('paymentsEnabled (boolean) is required');
    }

    await this.paymentService.setPaymentsEnabled(body.paymentsEnabled);
    return { paymentsEnabled: body.paymentsEnabled };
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

    // Kill switch: block NEW orders while payments are switched off. The
    // confirmation paths (callback / IPN / order-status) stay live so anyone
    // who already paid can still be confirmed.
    if (!(await this.paymentService.paymentsEnabled())) {
      throw new ServiceUnavailableException('Payments are temporarily unavailable.');
    }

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

  /**
   * Authenticated order status lookup used by the client to confirm a payment
   * after returning from Pesapal. Re-checks Pesapal live and, when COMPLETED,
   * runs the (idempotent) grant flow — so confirmation no longer depends on the
   * IPN arriving.
   */
  @Get('pesapal/order-status')
  async getPesapalOrderStatus(
    @Headers() headers: Record<string, string>,
    @Query('merchantReference') merchantReference: string,
  ) {
    if (!merchantReference) {
      throw new BadRequestException('merchantReference is required');
    }

    const user = await this.supabase.getCurrentUser(headers['authorization']);
    const client = this.supabase.getClient();

    const { data: order, error } = await client
      .from('pesapal_orders')
      .select('order_tracking_id, status, user_id')
      .eq('merchant_reference', merchantReference)
      .single();

    if (error || !order) throw new NotFoundException('Order not found');
    if (order.user_id !== user.id) throw new ForbiddenException('Not your order');

    if (order.status === 'COMPLETED') return { status: 'COMPLETED' };

    const status = await this.pesapalService.getTransactionStatus(order.order_tracking_id);
    await this.processPaymentResult(status, merchantReference);
    return { status: status.paymentStatus };
  }

  private async processPaymentResult(
    status: any,
    merchantReference: string,
  ) {
    const client = this.supabase.getClient();

    if (status.paymentStatus !== 'COMPLETED') {
      if (merchantReference) {
        // Record the failure — but never downgrade an order that already
        // completed (Pesapal can deliver out-of-order notifications).
        await client.from('pesapal_orders')
          .update({ status: status.paymentStatus ?? 'FAILED', updated_at: new Date().toISOString() })
          .eq('merchant_reference', merchantReference)
          .neq('status', 'COMPLETED');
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

    // Claim the order atomically so callback / IPN / client polling can race
    // each other safely — only the winner grants. Claim from any non-COMPLETED
    // state (an order can be marked FAILED before a late COMPLETED arrives).
    // If granting fails we roll the claim back so the next check can retry.
    const { data: claimed, error: claimError } = await client
      .from('pesapal_orders')
      .update({ status: 'COMPLETED', updated_at: new Date().toISOString() })
      .eq('merchant_reference', merchantReference)
      .neq('status', 'COMPLETED')
      .select('merchant_reference');

    if (claimError) {
      this.logger.error(`Failed to claim order ${merchantReference}`, claimError);
      throw claimError;
    }

    if (!claimed || claimed.length === 0) return;

    try {
      await this.paymentService.grantEntitlement(
        order.user_id,
        plan.tier,
        plan.durationMonths,
        order.plan_id,
      );
    } catch (grantError) {
      await client
        .from('pesapal_orders')
        .update({ status: 'PENDING', updated_at: new Date().toISOString() })
        .eq('merchant_reference', merchantReference);
      this.logger.error(`Failed to grant entitlement for ${merchantReference}`, grantError);
      throw grantError;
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
