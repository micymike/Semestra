import { Logger, NotFoundException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { WrapService } from './wrap.service';
import { buildWrap, WRAP_SOURCES } from './wrap-story';

function query(result: unknown) { return { abortSignal: jest.fn().mockResolvedValue(result) }; }
function setup(counts = [5, 10, 4, 3, 3600]) {
  const cached = { data: null, error: null };
  const eq = jest.fn().mockReturnValue({ abortSignal: jest.fn().mockReturnValue({ error: null, maybeSingle: jest.fn().mockResolvedValue(cached) }) });
  const upsert = jest.fn(() => query({ error: null }));
  const client = { from: jest.fn(() => ({ select: jest.fn(() => ({ eq })), upsert, delete: jest.fn(() => ({ eq })) })), rpc: jest.fn((_name, args) => query({ data: { count: counts[WRAP_SOURCES.indexOf(args.p_source)], firstAt: '2026-10-01T00:00:00Z' }, error: null })) };
  const supabase = { getClient: jest.fn(() => client), getCurrentUser: jest.fn().mockResolvedValue({ id: 'verified-owner' }) };
  const config = { get: jest.fn().mockReturnValue('true') };
  return { service: new WrapService(supabase as any, config as any), client, supabase, config, cached, eq, upsert };
}

describe('WrapService ownership and recovery', () => {
  beforeEach(() => { jest.useFakeTimers().setSystemTime(new Date('2026-12-05T09:00:00Z')); jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => {}); });
  afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });
  it('derives identity from the token and sends only fixed aggregate parameters', async () => {
    const { service, supabase, client, eq, upsert } = setup();
    const snapshot = await service.getSnapshot('Bearer secret');
    expect(supabase.getCurrentUser).toHaveBeenCalledWith('Bearer secret');
    expect(eq).toHaveBeenCalledWith('user_id', 'verified-owner');
    expect(client.rpc).toHaveBeenCalledTimes(5);
    expect(client.rpc).toHaveBeenCalledWith('wrap_2026_source', expect.objectContaining({ p_user_id: 'verified-owner', p_start: '2025-12-31T21:00:00.000Z', p_end: '2026-12-05T09:00:00.000Z' }));
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ user_id: 'verified-owner', expires_at: '2026-12-05T10:00:00.000Z' }));
    expect(snapshot.variant).toBe('full');
    expect(JSON.stringify(snapshot)).not.toContain('secret');
  });
  it('rejects an invalid token before touching any aggregate or cache', async () => {
    const { service, supabase, client } = setup();
    supabase.getCurrentUser.mockRejectedValue(new UnauthorizedException());
    await expect(service.getSnapshot('Bearer fake')).rejects.toBeInstanceOf(UnauthorizedException);
    expect(client.from).not.toHaveBeenCalled();
    expect(client.rpc).not.toHaveBeenCalled();
  });
  it('honors the server kill switch', async () => {
    const { service, config, client } = setup(); config.get.mockReturnValue('false');
    await expect(service.getSnapshot('Bearer token')).rejects.toBeInstanceOf(NotFoundException);
    expect(client.rpc).not.toHaveBeenCalled();
  });
  it('uses a fresh owner-bound cache without rescanning sources', async () => {
    const { service, cached, client } = setup();
    Object.assign(cached, { data: { snapshot: buildWrap({ notes: { count: 5, firstAt: null } }), expires_at: '2026-12-05T10:00:00Z' } });
    const result = await service.getSnapshot('Bearer token');
    expect(result.facts[0].value).toBe(5); expect(client.rpc).not.toHaveBeenCalled();
  });
  it('discards an expired cache', async () => {
    const { service, cached, client } = setup();
    Object.assign(cached, { data: { snapshot: buildWrap({}), expires_at: '2026-12-05T08:00:00Z' } });
    await service.getSnapshot('Bearer token'); expect(client.rpc).toHaveBeenCalledTimes(5);
  });
  it('recovers from one unavailable source without false zeros or persona guesses', async () => {
    const { service, client, upsert } = setup();
    client.rpc.mockImplementation((_name, args) => query(args.p_source === 'messages' ? { data: null, error: { code: 'provider SQL details' } } : { data: { count: 5, firstAt: null }, error: null }));
    const result = await service.getSnapshot('Bearer token');
    expect(result.unavailableSources).toEqual(['messages']);
    expect(result.facts.some((fact) => fact.id === 'messages')).toBe(false);
    expect(result.persona).toBeNull();
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ expires_at: '2026-12-05T09:05:00.000Z' }));
  });
  it('never presents an all-source outage as an empty welcome story', async () => {
    const { service, client, upsert } = setup();
    client.rpc.mockImplementation(() => query({ error: { code: 'missing migration' } }));
    await expect(service.getSnapshot('Bearer token')).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(upsert).not.toHaveBeenCalled();
  });
  it('does not call partial zero evidence a new user', async () => {
    const { service, client } = setup([0, 0, 0, 0, 0]);
    client.rpc.mockImplementation((_name, args) => query(args.p_source === 'messages' ? { error: { code: 'timeout' } } : { data: { count: 0, firstAt: null } }));
    await expect(service.getSnapshot('Bearer token')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
  it('allows real empty history when all sources succeeded', async () => {
    expect((await setup([0, 0, 0, 0, 0]).service.getSnapshot('Bearer token')).variant).toBe('welcome');
  });
  it('coalesces concurrent requests for the same verified owner', async () => {
    const { service, client } = setup();
    const [a, b] = await Promise.all([service.getSnapshot('Bearer token'), service.getSnapshot('Bearer token')]);
    expect(a).toEqual(b); expect(client.rpc).toHaveBeenCalledTimes(5);
  });
  it('clears only the verified owner’s cached summary', async () => {
    const { service, eq, client } = setup();
    await service.deleteSnapshot('Bearer token');
    expect(client.from).toHaveBeenCalledWith('wrap_snapshots');
    expect(eq).toHaveBeenCalledWith('user_id', 'verified-owner');
    expect(client.rpc).not.toHaveBeenCalled();
  });
});
