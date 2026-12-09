import { Module } from '@nestjs/common';
import { WrapController } from './wrap.controller';
import { WrapService } from './wrap.service';

@Module({ controllers: [WrapController], providers: [WrapService] })
export class WrapModule {}
