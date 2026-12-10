import { Body, Controller, Get, Headers, MessageEvent, Param, ParseUUIDPipe, Post, Query, Sse } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Observable } from 'rxjs';
import { SupabaseService } from '../supabase/supabase.service';
import { AnswerStudyDto, CreateStudyRoomDto, JoinStudyRoomDto, LockStudyRoomDto, OpenJoinStudyRoomDto, PublishStudyDto, StudyMessageDto, StudyTimerDto, SubscribeStudyDto, VisibilityStudyRoomDto } from './study-rooms.dto';
import { StudyRoomsService } from './study-rooms.service';
@ApiTags('study-rooms')
@Controller('study-rooms')
export class StudyRoomsController {
  constructor(private readonly rooms: StudyRoomsService, private readonly auth: SupabaseService) {}
  private async user(header: string) { return this.auth.getCurrentUser(header); }
  @Post()
  async create(@Headers('authorization') auth: string, @Body() body: CreateStudyRoomDto) {
    return this.rooms.create(await this.user(auth), body.name, body.open === true);
  }
  @Post('join')
  async join(@Headers('authorization') auth: string, @Body() body: JoinStudyRoomDto) {
    return this.rooms.join(await this.user(auth), body.invite);
  }
  @Post('quick')
  async quick(@Headers('authorization') auth: string) {
    return this.rooms.quick(await this.user(auth));
  }
  @Post('open-join')
  async openJoin(@Headers('authorization') auth: string, @Body() body: OpenJoinStudyRoomDto) {
    return this.rooms.joinOpen(await this.user(auth), body.roomId);
  }
  // Declared before ':id': the literal segment must win over the UUID pipe.
  @Get('open')
  async open(@Headers('authorization') auth: string) {
    await this.user(auth);
    return this.rooms.listOpen();
  }
  @Get(':id')
  async get(@Headers('authorization') auth: string, @Param('id', ParseUUIDPipe) id: string, @Query('memberId', ParseUUIDPipe) memberId: string) {
    return this.rooms.snapshot(id, (await this.user(auth)).id, memberId);
  }
  @Sse(':id/events')
  async events(@Headers('authorization') auth: string, @Param('id', ParseUUIDPipe) id: string, @Query('memberId', ParseUUIDPipe) memberId: string): Promise<Observable<MessageEvent>> {
    const user = await this.user(auth);
    await this.rooms.snapshot(id, user.id, memberId);
    return this.rooms.events(id, user.id, memberId);
  }
  @Post(':id/:operation')
  async action(@Headers('authorization') auth: string, @Param('id', ParseUUIDPipe) id: string, @Query('memberId', ParseUUIDPipe) memberId: string, @Param('operation') operation: string) {
    return this.rooms.action(id, (await this.user(auth)).id, memberId, operation);
  }
  @Post(':id/timer/update')
  async timer(@Headers('authorization') auth: string, @Param('id', ParseUUIDPipe) id: string, @Query('memberId', ParseUUIDPipe) memberId: string, @Body() body: StudyTimerDto) {
    return this.rooms.timer(id, (await this.user(auth)).id, memberId, body);
  }
  @Post(':id/chat/send')
  async chat(@Headers('authorization') auth: string, @Param('id', ParseUUIDPipe) id: string, @Query('memberId', ParseUUIDPipe) memberId: string, @Body() body: StudyMessageDto) {
    return this.rooms.chat(id, (await this.user(auth)).id, memberId, body.text);
  }
  @Post(':id/lock/update')
  async lock(@Headers('authorization') auth: string, @Param('id', ParseUUIDPipe) id: string, @Query('memberId', ParseUUIDPipe) memberId: string, @Body() body: LockStudyRoomDto) {
    return this.rooms.lock(id, (await this.user(auth)).id, memberId, body.locked);
  }
  @Post(':id/visibility/update')
  async visibility(@Headers('authorization') auth: string, @Param('id', ParseUUIDPipe) id: string, @Query('memberId', ParseUUIDPipe) memberId: string, @Body() body: VisibilityStudyRoomDto) {
    return this.rooms.visibility(id, (await this.user(auth)).id, memberId, body.open);
  }
  @Post(':id/media/ice')
  async ice(@Headers('authorization') auth: string, @Param('id', ParseUUIDPipe) id: string, @Query('memberId', ParseUUIDPipe) memberId: string) {
    return this.rooms.ice(id, (await this.user(auth)).id, memberId);
  }
  @Post(':id/media/publish')
  async publish(@Headers('authorization') auth: string, @Param('id', ParseUUIDPipe) id: string, @Query('memberId', ParseUUIDPipe) memberId: string, @Body() body: PublishStudyDto) {
    return this.rooms.publish(id, (await this.user(auth)).id, memberId, body);
  }
  @Post(':id/media/ready')
  async ready(@Headers('authorization') auth: string, @Param('id', ParseUUIDPipe) id: string, @Query('memberId', ParseUUIDPipe) memberId: string) {
    return this.rooms.ready(id, (await this.user(auth)).id, memberId);
  }
  @Post(':id/media/subscribe')
  async subscribe(@Headers('authorization') auth: string, @Param('id', ParseUUIDPipe) id: string, @Query('memberId', ParseUUIDPipe) memberId: string, @Body() body: SubscribeStudyDto) {
    return this.rooms.subscribe(id, (await this.user(auth)).id, memberId, body.sourceId);
  }
  @Post(':id/media/answer')
  async answer(@Headers('authorization') auth: string, @Param('id', ParseUUIDPipe) id: string, @Query('memberId', ParseUUIDPipe) memberId: string, @Body() body: AnswerStudyDto) {
    return this.rooms.answer(id, (await this.user(auth)).id, memberId, body);
  }
}
