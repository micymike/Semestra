import { Module } from '@nestjs/common';
import { SupabaseModule } from '../supabase/supabase.module';
import { PaymentReconciliationService } from './payment-reconciliation.service';
import { PesapalService } from './pesapal.service';
import { SubscriptionManagerService } from './subscription-manager.service';
import { SubscriptionsController } from './subscriptions.controller';

@Module({
  imports: [SupabaseModule],
  controllers: [SubscriptionsController],
  providers: [PesapalService, SubscriptionManagerService, PaymentReconciliationService],
  exports: [SubscriptionManagerService],
})
export class SubscriptionsModule {}
