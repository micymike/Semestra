import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { StorageController } from './storage.controller';
import { R2Service } from './r2.service';
import { QuotaService } from './quota.service';
import { SupabaseModule } from '../supabase/supabase.module';

@Module({
  imports: [
    ConfigModule,
    SupabaseModule,
  ],
  controllers: [StorageController],
  providers: [R2Service, QuotaService],
  exports: [R2Service, QuotaService],
})
export class StorageModule {}
