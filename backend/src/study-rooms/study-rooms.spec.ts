import { ConfigService } from '@nestjs/config';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import axios from 'axios';
import { RedisService } from '../common/redis/redis.service';
import { CreateStudyRoomDto, JoinStudyRoomDto, PublishStudyDto, StudyTimerDto } from './study-rooms.dto';
import { assertStudyMember, MEMBER_LEASE, publicStudyRoom, ROOM_LIFETIME, StudyRoomsService, updateStudyTimer } from './study-rooms.service';
import { StudyRoom } from './study-rooms.types';

class MemoryRedis {
  values = new Map<string, string>();
  sorted = new Map<string, Set<string>>();
  async get(key: string) { return this.values.get(key) || null; }
  async set(key: string, value: string, ...options: unknown[]) {
    if (options.includes('NX') && this.values.has(key)) return null;
    this.values.set(key, value); return 'OK';
  }
  async eval(_script: string, _count: number, key: string, token: string) {
    if (this.values.get(key) === token) this.values.delete(key); return 1;
  }
  async incrby(key: string, value: number) { const n = Number(this.values.get(key) || 0) + value; this.values.set(key, String(n)); return n; }
  async incr(key: string) { return this.incrby(key, 1); }
  async expire() { return 1; }
  async zadd(key: string, _score: number, value: string) { const set = this.sorted.get(key) || new Set(); set.add(value); this.sorted.set(key, set); return 1; }
  async zrange(key: string) { return [...this.sorted.get(key) || []]; }
  async zrem(key: string, value: string) { this.sorted.get(key)?.delete(value); return 1; }
  multi() {
    const tasks: (() => Promise<unknown>)[] = []; const chain: any = {};
    for (const method of ['set', 'incrby', 'expire', 'incr', 'zadd']) chain[method] = (...args: unknown[]) => { tasks.push(() => (this as any)[method](...args)); return chain; };
    chain.exec = async () => { const result = []; for (const task of tasks) result.push([null, await task()]); return result; };
    return chain;
  }
}
const user = (id: string) => ({ id, user_metadata: { full_name: 'Student ' + id } });
function setup(extra: Record<string, string> = {}) {
  const redis = new MemoryRedis();
  const values = { STUDY_ROOMS_ENABLED: 'true', CLOUDFLARE_REALTIME_APP_ID: 'test', CLOUDFLARE_REALTIME_APP_SECRET: 'secret', ...extra };
  const config = { get: (key: string, fallback?: string) => values[key] ?? fallback } as unknown as ConfigService;
  const service = new StudyRoomsService(config, { getCoordinationClient: () => redis } as unknown as RedisService);
  return { redis, service };
}
function stored(redis: MemoryRedis, id: string): StudyRoom { return JSON.parse(redis.values.get('study:v1:room:' + id)!); }

describe('collaborative study rooms', () => {
  it.each([404, 410])('treats provider status %s as an already-closed session', async status => {
    const { service } = setup();
    const request = jest.spyOn(axios, 'request').mockRejectedValue({ isAxiosError: true, response: { status } });
    try {
      expect(await (service as any).closeSession({ id: 'closed-session', mids: ['0'] })).toBe(true);
    } finally { request.mockRestore(); }
  });
  it('limits each host to one active room and four creations per UTC day', async () => {
    const { service } = setup();
    const first = await service.create(user('host'), 'First');
    await expect(service.create(user('host'), 'Duplicate')).rejects.toThrow('existing study room');
    await service.action(first.room.id, 'host', first.memberId, 'end');
    for (const name of ['Second', 'Third', 'Fourth']) {
      const created = await service.create(user('host'), name);
      await service.action(created.room.id, 'host', created.memberId, 'end');
    }
    await expect(service.create(user('host'), 'Fifth')).rejects.toThrow('four study rooms per day');
  });
  it('retains failed provider cleanup for the next sweep', async () => {
    const { service, redis } = setup();
    const created = await service.create(user('host'), 'Study');
    const room = stored(redis, created.room.id);
    room.members[0].publisher = { id: 'pending-close', mids: ['0'] };
    room.members[0].publicationId = 'publication';
    redis.values.set('study:v1:room:' + room.id, JSON.stringify(room));
    const close = jest.spyOn(service as any, 'closeSession').mockResolvedValueOnce(false).mockResolvedValue(true);
    await service.action(room.id, 'host', created.memberId, 'end');
    const pending = stored(redis, room.id);
    expect(pending.members).toHaveLength(1);
    expect(pending.members[0].leaving).toBe(true);
    expect(pending.members[0].publicationId).toBeUndefined();
    expect(redis.sorted.get('study:v1:active')?.has(room.id)).toBe(true);
    await (service as any).sweep();
    expect(stored(redis, room.id).members).toHaveLength(0);
    expect(redis.sorted.get('study:v1:active')?.has(room.id)).toBe(false);
    expect(close).toHaveBeenCalledTimes(2);
  });
  it('creates private two-hour rooms and never exposes media secrets in snapshots', async () => {
    const { service, redis } = setup(); const start = Date.now();
    const created = await service.create(user('host'), 'Anatomy');
    expect(created.room.expiresAt).toBeGreaterThanOrEqual(start + ROOM_LIFETIME);
    expect(created.room.maxParticipants).toBe(5);
    expect(created.inviteUrl).toMatch(/^https:\/\/app\.semestra\.co\.ke\/study-together\?invite=[a-f0-9]{48}$/);
    const room = stored(redis, created.room.id);
    room.members[0].publisher = { id: 'private-session', mids: ['0'] };
    room.members[0].iceServers = [{ credential: 'private-turn-secret' }];
    expect(JSON.stringify(publicStudyRoom(room))).not.toContain('private-');
    expect(publicStudyRoom(room)).not.toHaveProperty('invite');
  });
  it('caps private rooms at five and open rooms at ten, preserving expiry for late joiners', async () => {
    const { service } = setup();
    const host = await service.create(user('host'), 'Study');
    const invite = new URL(host.inviteUrl).searchParams.get('invite')!;
    for (const id of ['two', 'three', 'four', 'five']) {
      const joined = await service.join(user(id), invite);
      expect(joined.room.expiresAt).toBe(host.room.expiresAt);
    }
    await expect(service.join(user('six'), invite)).rejects.toThrow('five students');
    const open = await service.quick(user('opener'));
    const openInvite = new URL(open.inviteUrl).searchParams.get('invite')!;
    for (let i = 2; i <= 10; i++) await service.join(user('open' + i), openInvite);
    await expect(service.join(user('open11'), openInvite)).rejects.toThrow('ten students');
  });
  it('serializes simultaneous joins across shared state', async () => {
    const { service } = setup(); const host = await service.create(user('host'), 'Study');
    const invite = new URL(host.inviteUrl).searchParams.get('invite')!;
    await service.join(user('two'), invite); await service.join(user('three'), invite); await service.join(user('four'), invite);
    const attempts = await Promise.allSettled([service.join(user('five'), invite), service.join(user('six'), invite)]);
    expect(attempts.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect((await service.snapshot(host.room.id, 'host', host.memberId)).members).toHaveLength(5);
  });
  it('requires ownership for snapshots, media and host controls', async () => {
    const { service } = setup(); const host = await service.create(user('host'), 'Study');
    await expect(service.snapshot(host.room.id, 'intruder', host.memberId)).rejects.toBeInstanceOf(ForbiddenException);
    const member = await service.join(user('student'), new URL(host.inviteUrl).searchParams.get('invite')!);
    await expect(service.timer(host.room.id, 'student', member.memberId, { action: 'start' })).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.action(host.room.id, 'student', member.memberId, 'end')).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.answer(host.room.id, 'student', member.memberId, { sessionId: 'someone-elses-session', sessionDescription: { type: 'answer', sdp: 'v=0' } })).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('locks invitations, rejects duplicate tabs, and allows explicit leave and rejoin', async () => {
    const { service } = setup(); const host = await service.create(user('host'), 'Study');
    const invite = new URL(host.inviteUrl).searchParams.get('invite')!;
    await expect(service.join(user('host'), invite)).rejects.toBeInstanceOf(ConflictException);
    await service.lock(host.room.id, 'host', host.memberId, true);
    await expect(service.join(user('student'), invite)).rejects.toBeInstanceOf(ForbiddenException);
    await service.lock(host.room.id, 'host', host.memberId, false);
    const member = await service.join(user('student'), invite);
    await service.action(host.room.id, 'student', member.memberId, 'leave');
    expect((await service.join(user('student'), invite)).memberId).not.toBe(member.memberId);
  });
  it('cleans up expired rooms without trusting the browser clock', async () => {
    const { service, redis } = setup(); const host = await service.create(user('host'), 'Study');
    const room = stored(redis, host.room.id); room.expiresAt = Date.now() - 1;
    redis.values.set('study:v1:room:' + room.id, JSON.stringify(room));
    await expect(service.timer(room.id, 'host', host.memberId, { action: 'start' })).rejects.toThrow('ended');
    await (service as any).sweep();
    expect(stored(redis, room.id).ended).toBe(true);
    expect(stored(redis, room.id).members).toHaveLength(0);
  });
  it('delivers a final ended snapshot after host cleanup removes media memberships', async () => {
    const { service } = setup(); const host = await service.create(user('host'), 'Study');
    const joined = await service.join(user('student'), new URL(host.inviteUrl).searchParams.get('invite')!);
    const ended = await service.action(host.room.id, 'host', host.memberId, 'end');
    expect(ended).toHaveProperty('ended', true);
    expect((await service.snapshot(host.room.id, 'student', joined.memberId)).ended).toBe(true);
    await expect(service.snapshot(host.room.id, 'intruder', joined.memberId)).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('does not restore access for students who left before the room ended', async () => {
    const { service } = setup(); const host = await service.create(user('host'), 'Study');
    const joined = await service.join(user('student'), new URL(host.inviteUrl).searchParams.get('invite')!);
    await service.action(host.room.id, 'student', joined.memberId, 'leave');
    await service.action(host.room.id, 'host', host.memberId, 'end');
    await expect(service.snapshot(host.room.id, 'student', joined.memberId)).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('reclaims disconnected participants after their lease', async () => {
    const { service, redis } = setup(); const host = await service.create(user('host'), 'Study');
    const invite = new URL(host.inviteUrl).searchParams.get('invite')!;
    const joined = await service.join(user('student'), invite); const room = stored(redis, host.room.id);
    room.members.find(m => m.id === joined.memberId)!.lastSeen = Date.now() - MEMBER_LEASE - 1;
    redis.values.set('study:v1:room:' + room.id, JSON.stringify(room));
    await (service as any).sweep();
    expect(stored(redis, room.id).members).toHaveLength(1);
  });
  it('fails closed without Redis or Cloudflare configuration', async () => {
    const { service } = setup({ STUDY_ROOMS_ENABLED: 'false' });
    await expect(service.create(user('host'), 'Study')).rejects.toThrow('not enabled');
    const broken = new StudyRoomsService({ get: () => 'true' } as any, { getCoordinationClient: () => { throw new Error('offline'); } } as any);
    await expect(broken.create(user('host'), 'Study')).rejects.toThrow('temporarily unavailable');
  });
  it('reserves a conservative monthly allowance and refuses more rooms', async () => {
    const { service, redis } = setup({ STUDY_ROOMS_MONTHLY_RESERVED_GB: '12' });
    await service.create(user('one'), 'Study');
    await expect(service.create(user('two'), 'Study')).rejects.toThrow('monthly');
    expect(redis.values.get('study:v1:reserved-gb:' + new Date().toISOString().slice(0, 7))).toBe('12');
    const mixed = setup({ STUDY_ROOMS_MONTHLY_RESERVED_GB: '52' });
    await mixed.service.quick(user('one'));
    await mixed.service.create(user('two'), 'Study');
    await expect(mixed.service.quick(user('three'))).rejects.toThrow('monthly');
  });
  it('keeps Pomodoro updates idempotent and bounded by the room expiry', async () => {
    const { service, redis } = setup(); const host = await service.create(user('host'), 'Study'); const room = stored(redis, host.room.id);
    updateStudyTimer(room, { action: 'start' }, 1000); const ends = room.timer.endsAt;
    updateStudyTimer(room, { action: 'start' }, 5000); expect(room.timer.endsAt).toBe(ends);
    updateStudyTimer(room, { action: 'pause' }, 11000); expect(room.timer.remainingSeconds).toBe(1490);
    updateStudyTimer(room, { action: 'reset', phase: 'break' }, 12000); expect(room.timer.remainingSeconds).toBe(300);
    room.expiresAt = 15000; updateStudyTimer(room, { action: 'start' }, 12000); expect(room.timer.endsAt).toBe(15000);
  });
  it('stores user-defined lengths and applies them on reset without disturbing a running timer', async () => {
    const { service, redis } = setup();
    const host = await service.create(user('host'), 'Study');
    const lengths = await service.timer(host.room.id, 'host', host.memberId, { action: 'lengths', focusMinutes: 50, breakMinutes: 10 });
    expect(lengths.timer.lengths).toEqual({ focus: 3000, break: 600 });
    expect(lengths.timer.remainingSeconds).toBe(3000);
    await service.timer(host.room.id, 'host', host.memberId, { action: 'start' });
    const running = await service.timer(host.room.id, 'host', host.memberId, { action: 'lengths', focusMinutes: 45, breakMinutes: 15 });
    expect(running.timer.status).toBe('running');
    expect(running.timer.lengths).toEqual({ focus: 2700, break: 900 });
    expect(running.timer.remainingSeconds).toBe(3000);
    await service.timer(host.room.id, 'host', host.memberId, { action: 'pause' });
    const reset = await service.timer(host.room.id, 'host', host.memberId, { action: 'reset', phase: 'break' });
    expect(reset.timer.remainingSeconds).toBe(900);
    expect(stored(redis, host.room.id).timer.lengths).toEqual({ focus: 2700, break: 900 });
  });
  it('rejects missing/oversized request data', async () => {
    expect(await validate(plainToInstance(CreateStudyRoomDto, { name: '' }))).not.toHaveLength(0);
    expect(await validate(plainToInstance(JoinStudyRoomDto, { invite: 'guessable' }))).not.toHaveLength(0);
    expect(await validate(plainToInstance(PublishStudyDto, { tracks: [{ mid: '0', trackName: 'camera' }] }))).not.toHaveLength(0);
    expect(await validate(plainToInstance(StudyTimerDto, { action: 'lengths', focusMinutes: 0, breakMinutes: 5 }))).not.toHaveLength(0);
    expect(await validate(plainToInstance(StudyTimerDto, { action: 'lengths', focusMinutes: 25, breakMinutes: 200 }))).not.toHaveLength(0);
    expect(await validate(plainToInstance(StudyTimerDto, { action: 'lengths', focusMinutes: 50, breakMinutes: 10 }))).toHaveLength(0);
    expect(await validate(plainToInstance(StudyTimerDto, { action: 'start' }))).toHaveLength(0);
  });
  it('rotates the publication id on every ready so peers resubscribe after a republish', async () => {
    const { service, redis } = setup();
    const created = await service.create(user('host'), 'Study');
    const republish = (session: string) => {
      const room = stored(redis, created.room.id);
      room.members[0].publisher = { id: session, mids: ['0'] };
      redis.values.set('study:v1:room:' + room.id, JSON.stringify(room));
    };
    const publishedId = (snap: any) => snap.members.find((m: any) => m.id === created.memberId).publicationId;
    republish('first-session');
    const first = publishedId(await service.ready(created.room.id, 'host', created.memberId));
    republish('second-session');
    const second = publishedId(await service.ready(created.room.id, 'host', created.memberId));
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(second).toMatch(/^[0-9a-f-]{36}$/);
    expect(second).not.toBe(first);
  });
  it('retries snapshots past transient lock contention', async () => {
    const { service, redis } = setup();
    const created = await service.create(user('host'), 'Study');
    await redis.set('study:v1:lock:' + created.room.id, 'blocking-instance');
    setTimeout(() => { redis.values.delete('study:v1:lock:' + created.room.id); }, 100);
    const snap = await service.snapshot(created.room.id, 'host', created.memberId);
    expect(snap.id).toBe(created.room.id);
  });
  it('keeps the event stream alive when a snapshot tick hits lock contention', async () => {
    jest.useFakeTimers();
    try {
      const { service } = setup();
      const ended = { id: 'room', ended: true };
      const snapshot = jest.spyOn(service, 'snapshot')
        .mockRejectedValueOnce(new ConflictException('busy'))
        .mockResolvedValue(ended as any);
      const events: any[] = [];
      const done = new Promise<void>(resolve => {
        service.events('room', 'user', 'member').subscribe({ next: event => events.push(event), complete: () => resolve() });
      });
      await jest.advanceTimersByTimeAsync(6000);
      await done;
      expect(snapshot).toHaveBeenCalledTimes(2);
      expect(events).toEqual([{ type: 'room', data: ended }]);
    } finally { jest.useRealTimers(); }
  });
  it('creates instant open rooms that share creation limits', async () => {
    const { service } = setup();
    const first = await service.quick(user('host'));
    expect(first.room.visibility).toBe('open');
    expect(first.room.maxParticipants).toBe(10);
    expect(first.room.name).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
    await expect(service.create(user('host'), 'Duplicate')).rejects.toThrow('existing study room');
    await service.action(first.room.id, 'host', first.memberId, 'end');
    for (let i = 0; i < 3; i++) {
      const created = await service.quick(user('host'));
      await service.action(created.room.id, 'host', created.memberId, 'end');
    }
    await expect(service.quick(user('host'))).rejects.toThrow('four study rooms per day');
  });
  it('lists open rooms with live counts and hides private or ended rooms', async () => {
    const { service } = setup();
    const open = await service.quick(user('host'));
    await service.create(user('private'), 'Secret');
    expect(await service.listOpen()).toEqual([
      { id: open.room.id, name: open.room.name, locked: false, expiresAt: open.room.expiresAt, maxParticipants: 10, members: 1 },
    ]);
    await service.join(user('student'), new URL(open.inviteUrl).searchParams.get('invite')!);
    expect((await service.listOpen())[0].members).toBe(2);
    await service.action(open.room.id, 'host', open.memberId, 'end');
    expect(await service.listOpen()).toEqual([]);
  });
  it('joins open rooms by id but keeps private rooms invite-only', async () => {
    const { service } = setup();
    const open = await service.quick(user('host'));
    expect((await service.joinOpen(user('student'), open.room.id)).room.members).toHaveLength(2);
    const hidden = await service.create(user('other'), 'Secret');
    await expect(service.joinOpen(user('student'), hidden.room.id)).rejects.toThrow('private');
    for (let i = 3; i <= 10; i++) await service.joinOpen(user('student' + i), open.room.id);
    await expect(service.joinOpen(user('student11'), open.room.id)).rejects.toThrow('ten students');
  });
  it('lets only the host flip a room between open and private', async () => {
    const { service } = setup();
    const room = await service.create(user('host'), 'Study');
    const member = await service.join(user('student'), new URL(room.inviteUrl).searchParams.get('invite')!);
    await expect(service.visibility(room.room.id, 'student', member.memberId, true)).rejects.toBeInstanceOf(ForbiddenException);
    expect(await service.listOpen()).toEqual([]);
    await service.visibility(room.room.id, 'host', room.memberId, true);
    expect(await service.listOpen()).toHaveLength(1);
    await service.visibility(room.room.id, 'host', room.memberId, false);
    expect(await service.listOpen()).toEqual([]);
  });
  it('resumes a reloaded member by clearing dead media while keeping membership', async () => {
    const { service, redis } = setup();
    const created = await service.create(user('host'), 'Study');
    const room = stored(redis, created.room.id);
    room.members[0].publisher = { id: 'dead-publisher', mids: ['0'] };
    room.members[0].receivers = [{ id: 'dead-receiver', sourceId: 'gone', mids: ['0'] }];
    room.members[0].publicationId = 'dead-publication';
    room.members[0].iceServers = [{ urls: 'stun:old' }];
    redis.values.set('study:v1:room:' + room.id, JSON.stringify(room));
    const close = jest.spyOn(service as any, 'closeSession').mockResolvedValue(true);
    try {
      const resumed: any = await service.action(room.id, 'host', created.memberId, 'resume');
      expect(resumed.members).toHaveLength(1);
      const after = stored(redis, room.id);
      expect(after.members[0].publisher).toBeUndefined();
      expect(after.members[0].receivers).toEqual([]);
      expect(after.members[0].publicationId).toBeUndefined();
      expect(after.members[0].iceServers).toBeUndefined();
      expect(after.orphaned || []).toHaveLength(0);
      expect(close).toHaveBeenCalledTimes(2);
    } finally { close.mockRestore(); }
  });
  it('parks failed resume closes for the sweep instead of blocking the reload', async () => {
    const { service, redis } = setup();
    const created = await service.create(user('host'), 'Study');
    const room = stored(redis, created.room.id);
    room.members[0].publisher = { id: 'stuck', mids: ['0'] };
    redis.values.set('study:v1:room:' + room.id, JSON.stringify(room));
    const close = jest.spyOn(service as any, 'closeSession').mockResolvedValueOnce(false).mockResolvedValueOnce(false).mockResolvedValue(true);
    try {
      await service.action(room.id, 'host', created.memberId, 'resume');
      expect(stored(redis, room.id).members[0].publisher).toBeUndefined();
      expect(stored(redis, room.id).orphaned).toHaveLength(1);
      await (service as any).sweep();
      expect(stored(redis, room.id).orphaned).toHaveLength(0);
    } finally { close.mockRestore(); }
  });
  it('refuses resume for members who are gone', async () => {
    const { service, redis } = setup();
    const created = await service.create(user('host'), 'Study');
    await expect(service.action(created.room.id, 'host', 'no-such-member', 'resume')).rejects.toBeInstanceOf(ForbiddenException);
    const room = stored(redis, created.room.id);
    room.members = [];
    redis.values.set('study:v1:room:' + room.id, JSON.stringify(room));
    await expect(service.action(room.id, 'host', created.memberId, 'resume')).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('resume on an ended room returns the ended snapshot for former members', async () => {
    const { service } = setup();
    const created = await service.create(user('host'), 'Study');
    const joined = await service.join(user('student'), new URL(created.inviteUrl).searchParams.get('invite')!);
    await service.action(created.room.id, 'host', created.memberId, 'end');
    const resumed: any = await service.action(created.room.id, 'student', joined.memberId, 'resume');
    expect(resumed.ended).toBe(true);
  });
  it('caps receiving connections per room size', async () => {
    const { service, redis } = setup();
    const host = await service.create(user('host'), 'Study');
    const member = await service.join(user('student'), new URL(host.inviteUrl).searchParams.get('invite')!);
    const room = stored(redis, host.room.id);
    room.members.find(m => m.id === member.memberId)!.receivers = [1, 2, 3, 4].map(i => ({ id: 'receiver' + i, sourceId: 'other' + i, mids: ['0'] }));
    const publisher = room.members.find(m => m.id === host.memberId)!;
    publisher.publisher = { id: 'publisher', mids: ['0'] };
    publisher.publicationId = 'publication';
    redis.values.set('study:v1:room:' + room.id, JSON.stringify(room));
    await expect(service.subscribe(room.id, 'student', member.memberId, host.memberId)).rejects.toThrow('Maximum receiving');
    const open = await service.quick(user('opener'));
    const guest = await service.joinOpen(user('guest'), open.room.id);
    const openRoom = stored(redis, open.room.id);
    openRoom.members.find(m => m.id === guest.memberId)!.receivers = [1, 2, 3, 4].map(i => ({ id: 'receiver' + i, sourceId: 'other' + i, mids: ['0'] }));
    const opener = openRoom.members.find(m => m.id === open.memberId)!;
    opener.publisher = { id: 'publisher', mids: ['0'] };
    opener.publicationId = 'publication';
    redis.values.set('study:v1:room:' + openRoom.id, JSON.stringify(openRoom));
    const provider = jest.spyOn(service as any, 'cloudflare').mockRejectedValue(new Error('provider is down'));
    try {
      // Four receivers fit an open room, so the request reaches the provider call.
      await expect(service.subscribe(openRoom.id, 'guest', guest.memberId, open.memberId)).rejects.toThrow('provider is down');
    } finally { provider.mockRestore(); }
  });
  it('lifts creation caps for unlimited local testing', async () => {
    const { service } = setup({ STUDY_ROOMS_UNLIMITED: 'true', STUDY_ROOMS_MONTHLY_RESERVED_GB: '12' });
    for (let i = 0; i < 6; i++) await service.quick(user('host'));
    expect((await service.listOpen()).length).toBe(6);
  });
  it('ignores the unlimited flag in production', async () => {
    const { service } = setup({ STUDY_ROOMS_UNLIMITED: 'true', NODE_ENV: 'production', STUDY_ROOMS_MONTHLY_RESERVED_GB: '12' });
    await service.create(user('host'), 'Study');
    await expect(service.create(user('host'), 'Second')).rejects.toThrow('monthly');
  });
});
