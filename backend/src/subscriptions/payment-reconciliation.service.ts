import { Injectable, Logger } from '@nestjs/common';
import { SupabaseService } from '../supabase/supabase.service';
import { PesapalService } from './pesapal.service';
import { SubscriptionManagerService } from './subscription-manager.service';

@Injectable()
export class PaymentReconciliationService {
  private readonly logger = new Logger(PaymentReconciliationService.name);
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly pesapal: PesapalService,
    private readonly subscriptionManager: SubscriptionManagerService,
  ) {}

  onApplicationBootstrap() {
    const intervalMs = Number(process.env.PAYMENT_RECONCILE_INTERVAL_MS) || 300_000;
    this.timer = setInterval(() => this.reconcile(), intervalMs);
    this.reconcile();
  }

  beforeApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  private async reconcile() {
    try {
      const supabase = this.supabaseService.getClient();
      const fiveMinAgo = new Date(Date.now() - 300_000).toISOString();

      const { data: pending } = await supabase
        .from('payment_transactions')
        .select('*')
        .eq('status', 'pending')
        .lt('created_at', fiveMinAgo)
        .order('created_at', { ascending: true });

      if (!pending?.length) return;

      for (const tx of pending) {
        await this.processTransaction(tx);
      }
    } catch (error) {
      this.logger.error('Reconciliation cycle failed', error);
    }
  }

  private async processTransaction(tx: any) {
    try {
      const status = await this.pesapal.getTransactionStatus(tx.order_tracking_id);
      const providerStatus = status?.payment_status_description || status?.status || status?.payment_status;
      const providerTransactionId = status?.confirmation_code || status?.payment_account || tx.order_tracking_id;
      const isComplete = this.pesapal.isCompletedStatus(providerStatus);

      const supabase = this.supabaseService.getClient();

      if (isComplete) {
        const { data: updated } = await supabase
          .from('payment_transactions')
          .update({
            status: 'completed',
            provider_status: providerStatus || null,
            processed_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq('id', tx.id)
          .eq('status', 'pending')
          .select('*')
          .maybeSingle();

        if (updated) {
          await this.subscriptionManager.activatePaidSubscription({
            userId: tx.user_id,
            planId: tx.plan_id,
            billingPeriod: tx.billing_period,
            paymentTransactionId: tx.id,
            providerTransactionId,
          });
          this.logger.log(`Reconciled pending transaction ${tx.id} -> activated`);
        }
      }
    } catch (error) {
      this.logger.warn(`Failed to reconcile transaction ${tx.id}`, error);
    }
  }
}
