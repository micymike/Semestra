import { Module } from '@nestjs/common';
import { SupabaseModule } from '../supabase/supabase.module';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';
import { AiController } from './ai.controller';
import { AiGatewayService } from './ai-gateway.service';

@Module({
  imports: [SupabaseModule, SubscriptionsModule],
  controllers: [AiController],
  providers: [AiGatewayService],
  exports: [AiGatewayService],
})
export class AiModule {}
