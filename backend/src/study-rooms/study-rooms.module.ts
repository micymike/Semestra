import { Module } from '@nestjs/common';
import { StudyRoomsController } from './study-rooms.controller';
import { StudyRoomsService } from './study-rooms.service';
@Module({ controllers: [StudyRoomsController], providers: [StudyRoomsService] })
export class StudyRoomsModule {}
