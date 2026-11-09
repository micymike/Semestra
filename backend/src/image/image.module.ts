import { Module } from '@nestjs/common';
import { StorageModule } from '../storage/storage.module';
import { SupabaseModule } from '../supabase/supabase.module';
import { ImageController } from './image.controller';
import { ImageService } from './image.service';

@Module({
  imports: [SupabaseModule, StorageModule],
  controllers: [ImageController],
  providers: [ImageService],
  exports: [ImageService],
})
export class ImageModule {}
