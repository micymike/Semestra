import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, MessageEvent, NotFoundException, OnModuleDestroy, OnModuleInit, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes, randomUUID } from 'crypto';
import axios from 'axios';
import { catchError, concatMap, filter, from, Observable, of, takeWhile, timer } from 'rxjs';
import { RedisService } from '../common/redis/redis.service';
import { AnswerStudyDto, PublishStudyDto, StudyTimerDto } from './study-rooms.dto';
import { StudyMediaSession, StudyMember, StudyRoom } from './study-rooms.types';

const PREFIX = 'study:v1:';
export const ROOM_LIFETIME = 2 * 60 * 60 * 1000;
export const MEMBER_LEASE = 90 * 1000;
const QUICK_ADJECTIVES = ['Focused', 'Quiet', 'Curious', 'Steady', 'Bright', 'Calm', 'Eager', 'Brave'];
const QUICK_NOUNS = ['Fox', 'Owl', 'Otter', 'Quokka', 'Heron', 'Mole', 'Newt', 'Wren'];
export function quickRoomName() {
  const pick = (words: string[]) => words[Math.floor(Math.random() * words.length)];
  return pick(QUICK_ADJECTIVES) + ' ' + pick(QUICK_NOUNS);
}
export const MAX_PRIVATE_PARTICIPANTS = 5;
export const MAX_OPEN_PARTICIPANTS = 10;
const RESERVED_GB_PRIVATE = 12;
const RESERVED_GB_OPEN = 40;
export function maxParticipants(visibility: 'open' | 'private') {
  return visibility === 'open' ? MAX_OPEN_PARTICIPANTS : MAX_PRIVATE_PARTICIPANTS;
}
export function publicStudyRoom(room: StudyRoom, now = Date.now()) {
  return {
    id: room.id, name: room.name, hostId: room.hostId, locked: room.locked, visibility: room.visibility,
    expiresAt: room.expiresAt, ended: room.ended || now >= room.expiresAt,
    serverTime: now, maxParticipants: maxParticipants(room.visibility),
    members: room.members.filter(m => !m.leaving && now - m.lastSeen < MEMBER_LEASE).map(m => ({
      id: m.id, userId: m.userId, name: m.name, publicationId: m.publicationId || null,
    })), timer: room.timer, messages: room.messages,
  };
}
type StudySnapshot = ReturnType<typeof publicStudyRoom>;
export function assertStudyMember(room: StudyRoom, userId: string, memberId: string): StudyMember {
  const member = room.members.find(m => m.id === memberId && m.userId === userId && !m.leaving);
  if (!member) throw new ForbiddenException('You are no longer in this study room.');
  return member;
}
export function updateStudyTimer(room: StudyRoom, body: StudyTimerDto, now = Date.now()) {
  const t = room.timer;
  t.lengths = t.lengths || { focus: 25 * 60, break: 5 * 60 };
  if (t.status === 'running' && t.endsAt !== null && t.endsAt <= now) {
    t.status = 'paused'; t.remainingSeconds = 0; t.endsAt = null;
  }
  if (body.action === 'lengths') {
    t.lengths = { focus: (body.focusMinutes ?? 25) * 60, break: (body.breakMinutes ?? 5) * 60 };
    if (t.status !== 'running') { t.remainingSeconds = t.phase === 'focus' ? t.lengths.focus : t.lengths.break; t.endsAt = null; }
    return;
  }
  if (body.action === 'reset') {
    t.phase = body.phase || t.phase;
    t.remainingSeconds = t.phase === 'focus' ? t.lengths.focus : t.lengths.break;
    t.status = 'paused'; t.endsAt = null;
  } else if (body.action === 'pause') {
    if (t.endsAt !== null) t.remainingSeconds = Math.max(0, Math.ceil((t.endsAt - now) / 1000));
    t.status = 'paused'; t.endsAt = null;
  } else if (t.status !== 'running') {
    if (t.remainingSeconds <= 0) t.remainingSeconds = t.phase === 'focus' ? t.lengths.focus : t.lengths.break;
    t.status = 'running'; t.endsAt = Math.min(room.expiresAt, now + t.remainingSeconds * 1000);
  }
}

@Injectable()
export class StudyRoomsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(StudyRoomsService.name);
  private sweepTimer?: ReturnType<typeof setInterval>;
  private sweeping = false;
  constructor(private readonly config: ConfigService, private readonly redisService: RedisService) {}
  onModuleInit() {
    this.sweepTimer = setInterval(() => { void this.sweep(); }, 15000);
    this.sweepTimer.unref();
  }
  onModuleDestroy() { if (this.sweepTimer) clearInterval(this.sweepTimer); }
  private get redis() {
    try { return this.redisService.getCoordinationClient(); }
    catch { throw new ServiceUnavailableException('Study rooms are temporarily unavailable.'); }
  }
  private configured() {
    if (this.config.get('STUDY_ROOMS_ENABLED') !== 'true' || !this.config.get('CLOUDFLARE_REALTIME_APP_ID') || !this.config.get('CLOUDFLARE_REALTIME_APP_SECRET')) {
      throw new ServiceUnavailableException('Study rooms are not enabled yet.');
    }
  }
  private unlimited() {
    // Local testing only: the flag is dead in production, where the deploy
    // pins NODE_ENV=production, so it can never lift caps on the server.
    return this.config.get('STUDY_ROOMS_UNLIMITED') === 'true' && this.config.get('NODE_ENV') !== 'production';
  }
  private async withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const redis = this.redis, token = randomUUID(), lockKey = PREFIX + 'lock:' + key;
    // All instances share the lock. Never fall back to a local Map or cache.
    if (await redis.set(lockKey, token, 'PX', 60000, 'NX') !== 'OK') {
      throw new ConflictException('This room is updating. Please try again.');
    }
    try { return await fn(); }
    finally {
      await redis.eval('if redis.call("get",KEYS[1]) == ARGV[1] then return redis.call("del",KEYS[1]) end return 0', 1, lockKey, token);
    }
  }
  private async save(room: StudyRoom) {
    await this.redis.set(PREFIX + 'room:' + room.id, JSON.stringify(room), 'EX', 86400);
  }
  private async load(id: string) {
    const data = await this.redis.get(PREFIX + 'room:' + id);
    if (!data) throw new NotFoundException('Study room not found.');
    return JSON.parse(data) as StudyRoom;
  }
  private async mutate<T>(id: string, userId: string, memberId: string, fn: (room: StudyRoom, member: StudyMember) => Promise<T>, allowEnded = false) {
    return this.withLock(id, async () => {
      const room = await this.load(id), member = assertStudyMember(room, userId, memberId);
      if (!allowEnded && (room.ended || Date.now() >= room.expiresAt)) throw new ConflictException('This study session has ended.');
      member.lastSeen = Date.now();
      try { return await fn(room, member); }
      finally { await this.save(room); }
    });
  }
  private host(room: StudyRoom, userId: string) {
    if (room.hostId !== userId) throw new ForbiddenException('Only the host can do this.');
  }
  private newMember(user: any): StudyMember {
    return { id: randomUUID(), userId: user.id, name: String(user.user_metadata?.full_name || user.user_metadata?.name || 'Student').slice(0, 60), lastSeen: Date.now(), receivers: [] };
  }
  async create(user: any, name: string, open = false) {
    this.configured();
    if (!name.trim()) throw new BadRequestException('Give your study room a name.');
    return this.createRoom(user, name.trim(), open ? 'open' : 'private');
  }
  async quick(user: any) {
    this.configured();
    return this.createRoom(user, quickRoomName(), 'open');
  }
  private async createRoom(user: any, name: string, visibility: 'open' | 'private') {
    return this.withLock('creation', async () => {
      const redis = this.redis, now = Date.now(), month = new Date(now).toISOString().slice(0, 7), day = new Date(now).toISOString().slice(0, 10);
      const monthlyKey = PREFIX + 'reserved-gb:' + month, dailyKey = PREFIX + 'created:' + user.id + ':' + day;
      const budget = Number(this.config.get('STUDY_ROOMS_MONTHLY_RESERVED_GB', '600'));
      const reservation = visibility === 'open' ? RESERVED_GB_OPEN : RESERVED_GB_PRIVATE;
      if (!this.unlimited()) {
        if (!Number.isFinite(budget) || budget <= 0 || Number(await redis.get(monthlyKey) || 0) + reservation > budget) throw new ConflictException('The monthly study-room allowance has been reached.');
        if (Number(await redis.get(dailyKey) || 0) >= 4) throw new ConflictException('You can create four study rooms per day.');
        const active = await redis.get(PREFIX + 'host:' + user.id);
        if (active) {
          const previous = await this.load(active).catch(() => null);
          if (previous && !previous.ended && previous.expiresAt > now) throw new ConflictException('End your existing study room before creating another.');
        }
      }
      const member = this.newMember(user);
      const room: StudyRoom = { id: randomUUID(), name, visibility, hostId: user.id, invite: randomBytes(24).toString('hex'), createdAt: now, expiresAt: now + ROOM_LIFETIME, ended: false, locked: false, members: [member], timer: { phase: 'focus', status: 'paused', remainingSeconds: 1500, endsAt: null, lengths: { focus: 1500, break: 300 } }, messages: [] };
      // Reserve conservatively, do not refund abandoned rooms (prevents create/leave abuse).
      const batch = redis.multi().set(PREFIX + 'room:' + room.id, JSON.stringify(room), 'EX', 86400)
        .set(PREFIX + 'invite:' + room.invite, room.id, 'EX', 7200).set(PREFIX + 'host:' + user.id, room.id, 'EX', 7200)
        .zadd(PREFIX + 'active', room.expiresAt, room.id);
      if (!this.unlimited()) batch.incrby(monthlyKey, reservation).expire(monthlyKey, 40 * 86400).incr(dailyKey).expire(dailyKey, 172800);
      const result = await batch.exec();
      if (!result || result.some(([error]) => error)) throw new ServiceUnavailableException('Could not create the study room.');
      return { room: publicStudyRoom(room), memberId: member.id, inviteUrl: 'https://app.semestra.co.ke/study-together?invite=' + room.invite };
    });
  }
  async join(user: any, invite: string) {
    this.configured();
    const id = await this.redis.get(PREFIX + 'invite:' + invite);
    if (!id) throw new NotFoundException('This invitation is invalid or has expired.');
    return this.withLock(id, async () => this.addMember(user, await this.load(id)));
  }
  async joinOpen(user: any, roomId: string) {
    this.configured();
    return this.withLock(roomId, async () => {
      const room = await this.load(roomId);
      if (room.visibility !== 'open') throw new ForbiddenException('This room is private. Ask the host for an invite link.');
      return this.addMember(user, room);
    });
  }
  private async addMember(user: any, room: StudyRoom) {
    if (room.ended || room.expiresAt <= Date.now()) throw new ConflictException('This study session has ended.');
    if (room.locked && room.hostId !== user.id) throw new ForbiddenException('The host has locked this room.');
    await this.cleanup(room);
    if (room.members.some(m => m.userId === user.id && !m.leaving)) throw new ConflictException('You are already in this room in another tab. Leave there first, or wait 90 seconds after closing it.');
    const max = maxParticipants(room.visibility);
    if (room.members.length >= max) throw new ConflictException(`This room already has ${max === MAX_OPEN_PARTICIPANTS ? 'ten' : 'five'} students.`);
    const member = this.newMember(user); room.members.push(member); await this.save(room);
    return { room: publicStudyRoom(room), memberId: member.id, inviteUrl: 'https://app.semestra.co.ke/study-together?invite=' + room.invite };
  }
  async snapshot(id: string, userId: string, memberId: string, attempts = 3) {
    try {
      return await this.withLock(id, async () => {
        const room = await this.load(id);
        const member = room.members.find(m => m.id === memberId && m.userId === userId && !m.leaving);
        const closedMember = room.ended && room.closedMembers?.some(m => m.id === memberId && m.userId === userId);
        if (!member && !closedMember) throw new ForbiddenException('You are no longer in this study room.');
        if (member && !room.ended && Date.now() < room.expiresAt) { member.lastSeen = Date.now(); await this.save(room); }
        return publicStudyRoom(room);
      });
    } catch (error) {
      // Short-lived contention (a peer mid-chat/timer/snapshot): wait and retry
      // the read. Long holds still surface as conflicts to the caller.
      if (error instanceof ConflictException && attempts > 1) {
        await new Promise(resolve => setTimeout(resolve, 200));
        return this.snapshot(id, userId, memberId, attempts - 1);
      }
      throw error;
    }
  }
  events(id: string, userId: string, memberId: string): Observable<MessageEvent> {
    return timer(0, 5000).pipe(
      concatMap(() => from(this.snapshot(id, userId, memberId)).pipe(
        // A locked room is transient contention (a peer mid-publish), not a dead
        // connection: skip the tick and deliver the next snapshot instead of killing the stream.
        catchError((error: unknown) => {
          if (error instanceof ConflictException) return of(null);
          throw error;
        }),
      )),
      filter((room): room is StudySnapshot => room !== null),
      takeWhile(room => !room.ended, true),
      concatMap(room => of({ type: 'room', data: room } as MessageEvent)),
      catchError(() => of({ type: 'room-error', data: { message: 'Connection to the study room was lost. Please rejoin.' } })),
    );
  }
  async action(id: string, userId: string, memberId: string, operation: string) {
    if (!['leave', 'end', 'media-reset', 'resume'].includes(operation)) throw new NotFoundException();
    if (operation === 'resume') return this.resumeRoom(id, userId, memberId);
    return this.mutate(id, userId, memberId, async (room, member) => {
      if (operation === 'end') { this.host(room, userId); room.ended = true; }
      else if (operation === 'leave') member.leaving = true;
      else {
        if (!await this.closeMember(member)) throw new ServiceUnavailableException('Media cleanup is still in progress. Try again shortly.');
        member.publisher = undefined; member.publicationId = undefined; member.receivers = [];
      }
      await this.cleanup(room);
      return operation === 'end' ? publicStudyRoom(room) : { success: true };
    }, true);
  }
  private async resumeRoom(id: string, userId: string, memberId: string) {
    return this.withLock(id, async () => {
      const room = await this.load(id);
      const member = room.members.find(m => m.id === memberId && m.userId === userId && !m.leaving);
      const closedMember = room.ended && room.closedMembers?.some(m => m.id === memberId && m.userId === userId);
      if (!member && !closedMember) throw new ForbiddenException('You are no longer in this study room.');
      if (!member) return publicStudyRoom(room);
      // The reloaded page lost its peer connections: drop the dead provider
      // sessions so the client can publish fresh ones under the same member.
      // Failed closes park for the sweep rather than blocking the resume.
      const sessions = [...(member.publisher ? [member.publisher] : []), ...member.receivers];
      member.publisher = undefined; member.publicationId = undefined; member.receivers = []; member.iceServers = undefined;
      member.lastSeen = Date.now();
      const results = await Promise.all(sessions.map(s => this.closeSession(s)));
      sessions.forEach((s, i) => { if (!results[i]) (room.orphaned = room.orphaned || []).push(s); });
      await this.cleanup(room);
      await this.save(room);
      return publicStudyRoom(room);
    });
  }
  async timer(id: string, userId: string, memberId: string, body: StudyTimerDto) {
    return this.mutate(id, userId, memberId, async room => { this.host(room, userId); updateStudyTimer(room, body); return publicStudyRoom(room); });
  }
  async chat(id: string, userId: string, memberId: string, text: string) {
    if (!text.trim()) throw new BadRequestException('Write a message first.');
    return this.mutate(id, userId, memberId, async (room, member) => {
      room.messages.push({ id: randomUUID(), memberId, name: member.name, text: text.trim(), createdAt: Date.now() });
      room.messages = room.messages.slice(-50); return publicStudyRoom(room);
    });
  }
  async lock(id: string, userId: string, memberId: string, locked: boolean) {
    return this.mutate(id, userId, memberId, async room => { this.host(room, userId); room.locked = locked; return publicStudyRoom(room); });
  }
  async visibility(id: string, userId: string, memberId: string, open: boolean) {
    return this.mutate(id, userId, memberId, async room => { this.host(room, userId); room.visibility = open ? 'open' : 'private'; return publicStudyRoom(room); });
  }
  async listOpen() {
    this.configured();
    const ids = await this.redis.zrange(PREFIX + 'active', '0', '49');
    const now = Date.now(), rooms = [];
    for (const id of ids) {
      const room = await this.load(id).catch(() => null);
      if (!room || room.ended || room.expiresAt <= now || room.visibility !== 'open') continue;
      rooms.push({
        id: room.id, name: room.name, locked: room.locked, expiresAt: room.expiresAt, maxParticipants: maxParticipants(room.visibility),
        members: room.members.filter(m => !m.leaving && now - m.lastSeen < MEMBER_LEASE).length,
      });
    }
    return rooms;
  }
  private async cloudflare(path: string, method: 'POST' | 'PUT' | 'GET', body?: unknown, closing = false): Promise<any> {
    if (!closing) this.configured();
    try {
      const result = await axios.request({ url: 'https://rtc.live.cloudflare.com/v1/apps/' + encodeURIComponent(this.config.get('CLOUDFLARE_REALTIME_APP_ID')) + path, method, data: body, timeout: 10000,
        headers: { Authorization: 'Bearer ' + this.config.get('CLOUDFLARE_REALTIME_APP_SECRET'), 'Content-Type': 'application/json' } });
      if (result.data?.errorCode) throw new Error('Provider rejected operation');
      return result.data;
    } catch (error) {
      if (closing && axios.isAxiosError(error) && [404, 410].includes(error.response?.status)) return { tracks: [] };
      this.logger.warn('Cloudflare study-media request failed');
      throw new ServiceUnavailableException('The video connection failed. Please reconnect.');
    }
  }
  private tracksSucceeded(result: any, count: number) {
    if (!Array.isArray(result.tracks) || result.tracks.length !== count || result.tracks.some((t: any) => t.errorCode || typeof t.mid !== 'string')) throw new ServiceUnavailableException('Some media tracks failed. Please reconnect.');
  }
  async ice(id: string, userId: string, memberId: string) {
    return this.mutate(id, userId, memberId, async (room, member) => {
      this.configured();
      if (member.iceServers) return { iceServers: member.iceServers };
      const key = this.config.get('CLOUDFLARE_TURN_KEY_ID'), secret = this.config.get('CLOUDFLARE_TURN_KEY_SECRET');
      if (!key || !secret) return { iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] };
      try {
        const { data } = await axios.post('https://rtc.live.cloudflare.com/v1/turn/keys/' + encodeURIComponent(key) + '/credentials/generate-ice-servers',
          { ttl: Math.max(1, Math.ceil((room.expiresAt - Date.now()) / 1000)) },
          { timeout: 10000, headers: { Authorization: 'Bearer ' + secret } });
        if (!Array.isArray(data.iceServers)) throw new Error('Invalid TURN response');
        member.iceServers = data.iceServers.map((server: any) => ({ ...server, urls: (Array.isArray(server.urls) ? server.urls : [server.urls]).filter((url: string) => !/:53(?:\?|$)/.test(url)) }));
        return { iceServers: member.iceServers };
      } catch { throw new ServiceUnavailableException('Could not prepare the video connection.'); }
    });
  }
  async publish(id: string, userId: string, memberId: string, body: PublishStudyDto) {
    if (body.sessionDescription.type !== 'offer' || new Set(body.tracks.map(t => t.trackName)).size !== body.tracks.length || new Set(body.tracks.map(t => t.mid)).size !== body.tracks.length) throw new BadRequestException('Invalid media offer.');
    // Reject hidden extra media/data sections; only one audio and one video publication.
    const mediaLines = body.sessionDescription.sdp.split(/\r?\n/).filter(l => l.startsWith('m='));
    if (mediaLines.length !== body.tracks.length || mediaLines.some(l => !/^m=(audio|video) /.test(l))) throw new BadRequestException('Only camera and microphone media are allowed.');
    return this.mutate(id, userId, memberId, async (room, member) => {
      if (member.publisher) throw new ConflictException('Reconnect before starting another camera connection.');
      const created = await this.cloudflare('/sessions/new', 'POST');
      if (typeof created.sessionId !== 'string') throw new ServiceUnavailableException('Could not create a video connection.');
      member.publisher = { id: created.sessionId, mids: [] }; await this.save(room);
      const result = await this.cloudflare('/sessions/' + encodeURIComponent(created.sessionId) + '/tracks/new', 'POST', { sessionDescription: body.sessionDescription, tracks: body.tracks.map(t => ({ ...t, location: 'local' })) });
      member.publisher.mids = (result.tracks || []).filter((t: any) => !t.errorCode && typeof t.mid === 'string').map((t: any) => t.mid);
      this.tracksSucceeded(result, body.tracks.length);
      if (result.sessionDescription?.type !== 'answer') throw new ServiceUnavailableException('Invalid video connection response.');
      return { ...result, sessionId: created.sessionId };
    });
  }
  async ready(id: string, userId: string, memberId: string) {
    return this.mutate(id, userId, memberId, async (room, member) => {
      if (!member.publisher?.mids.length) throw new ConflictException('Publish your media first.');
      // Every publish is a new provider session: always rotate so peers drop
      // subscriptions to the previous session and resubscribe to this one.
      member.publicationId = randomUUID(); return publicStudyRoom(room);
    });
  }
  async subscribe(id: string, userId: string, memberId: string, sourceId: string) {
    return this.mutate(id, userId, memberId, async (room, member) => {
      const source = room.members.find(m => m.id === sourceId && m.id !== member.id && !m.leaving && m.publicationId && Date.now() - m.lastSeen < MEMBER_LEASE);
      if (!source?.publisher) throw new NotFoundException('That student is no longer publishing media.');
      const previous = member.receivers.find(s => s.sourceId === sourceId);
      if (previous) {
        if (!await this.closeSession(previous)) throw new ServiceUnavailableException('The previous video connection is still closing.');
        member.receivers = member.receivers.filter(s => s !== previous);
      }
      if (member.receivers.length >= maxParticipants(room.visibility) - 1) throw new ConflictException('Maximum receiving connections reached.');
      const created = await this.cloudflare('/sessions/new', 'POST');
      if (typeof created.sessionId !== 'string') throw new ServiceUnavailableException('Could not create a video connection.');
      const session: StudyMediaSession = { id: created.sessionId, sourceId, mids: [], awaitingAnswer: true };
      member.receivers.push(session); await this.save(room);
      const info = await this.cloudflare('/sessions/' + encodeURIComponent(source.publisher.id), 'GET');
      const tracks = (info.tracks || []).filter((t: any) => t.location === 'local' && ['camera', 'microphone'].includes(t.trackName) && source.publisher.mids.includes(t.mid));
      if (!tracks.length) throw new ConflictException('That student is still connecting.');
      const result = await this.cloudflare('/sessions/' + encodeURIComponent(session.id) + '/tracks/new', 'POST', { tracks: tracks.map((t: any) => ({ location: 'remote', sessionId: source.publisher.id, trackName: t.trackName })) });
      session.mids = (result.tracks || []).filter((t: any) => !t.errorCode && typeof t.mid === 'string').map((t: any) => t.mid);
      this.tracksSucceeded(result, tracks.length);
      if (result.sessionDescription?.type !== 'offer') throw new ServiceUnavailableException('Invalid video connection response.');
      return { ...result, sessionId: session.id };
    });
  }
  async answer(id: string, userId: string, memberId: string, body: AnswerStudyDto) {
    if (body.sessionDescription.type !== 'answer') throw new BadRequestException('An answer is required.');
    return this.mutate(id, userId, memberId, async (_room, member) => {
      const session = member.receivers.find(s => s.id === body.sessionId && s.awaitingAnswer);
      if (!session) throw new ForbiddenException('You do not own this pending connection.');
      const result = await this.cloudflare('/sessions/' + encodeURIComponent(session.id) + '/renegotiate', 'PUT', { sessionDescription: body.sessionDescription });
      session.awaitingAnswer = false; return result;
    });
  }
  private async closeSession(session: StudyMediaSession) {
    try {
      // Inspect even after a lost tracks/new response: mids might not have been saved.
      const info = await this.cloudflare('/sessions/' + encodeURIComponent(session.id), 'GET', undefined, true);
      const mids = [...new Set([...session.mids, ...(info.tracks || []).map((t: any) => t.mid).filter((mid: unknown) => typeof mid === 'string')])];
      if (!mids.length) return true;
      const result = await this.cloudflare('/sessions/' + encodeURIComponent(session.id) + '/tracks/close', 'PUT', { tracks: mids.map(mid => ({ mid })), force: true }, true);
      return Array.isArray(result.tracks) && (result.tracks.length === mids.length || result.tracks.length === 0) && result.tracks.every((t: any) => !t.errorCode || t.errorCode === 'close_track_error');
    } catch { return false; }
  }
  private async closeMember(member: StudyMember) {
    const sessions = [...(member.publisher ? [member.publisher] : []), ...member.receivers];
    const results = await Promise.all(sessions.map(s => this.closeSession(s)));
    return results.every(Boolean);
  }
  private async cleanup(room: StudyRoom) {
    const now = Date.now();
    if (now >= room.expiresAt || this.config.get('STUDY_ROOMS_ENABLED') !== 'true') room.ended = true;
    if (room.ended && !room.closedMembers) room.closedMembers = room.members.filter(m => !m.leaving).map(m => ({ id: m.id, userId: m.userId }));
    if (room.timer.status === 'running' && room.timer.endsAt !== null && room.timer.endsAt <= now) {
      room.timer.status = 'paused'; room.timer.remainingSeconds = 0; room.timer.endsAt = null;
    }
    if (room.orphaned?.length) {
      const results = await Promise.all(room.orphaned.map(s => this.closeSession(s)));
      room.orphaned = room.orphaned.filter((_, i) => !results[i]);
    }
    const stale = room.members.filter(m => room.ended || m.leaving || now - m.lastSeen >= MEMBER_LEASE);
    await Promise.all(stale.map(async member => {
      member.leaving = true; member.publicationId = undefined;
      if (await this.closeMember(member)) room.members = room.members.filter(m => m.id !== member.id);
    }));
    // Remove subscriptions to departed publishers as well.
    await Promise.all(room.members.map(async member => {
      const expired = member.receivers.filter(s => !room.members.some(m => m.id === s.sourceId && !m.leaving && m.publicationId));
      await Promise.all(expired.map(async s => { if (await this.closeSession(s)) member.receivers = member.receivers.filter(r => r !== s); }));
    }));
    if (!room.members.length) room.ended = true;
    if (room.ended && !room.members.length) await this.redis.zrem(PREFIX + 'active', room.id);
  }
  private async sweep() {
    if (this.sweeping) return;
    this.sweeping = true;
    try {
      const ids = await this.redis.zrange(PREFIX + 'active', '0', '-1');
      await Promise.all(ids.map(id => this.withLock(id, async () => {
        const room = await this.load(id); await this.cleanup(room); await this.save(room);
      }).catch(async error => {
        if (error instanceof NotFoundException) await this.redis.zrem(PREFIX + 'active', id);
        else if (!(error instanceof ConflictException)) this.logger.warn('Study-room cleanup will retry');
      })));
    } catch { /* Redis outages must never admit rooms; retry cleanup on next sweep. */ }
    finally { this.sweeping = false; }
  }
}
