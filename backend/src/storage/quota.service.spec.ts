import { HttpException } from '@nestjs/common';
import { DEFAULT_QUOTA_BYTES, QuotaService } from './quota.service';

function buildService(values: Record<string, string | undefined> = {}, rpcData: any = 0, rpcError: any = null) {
  const rpc = jest.fn(async () => ({ data: rpcData, error: rpcError }));
  const service = new QuotaService(
    { get: jest.fn((key: string) => values[key]) } as any,
    { getClient: () => ({ rpc }) } as any,
  );
  return { service, rpc };
}

describe('QuotaService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('reports used bytes against the 2GB default', async () => {
    const { service, rpc } = buildService({}, 512 * 1024 * 1024);
    const q = await service.getQuota('u1');
    expect(q).toEqual({ usedBytes: 512 * 1024 * 1024, limitBytes: DEFAULT_QUOTA_BYTES, percent: 25 });
    expect(DEFAULT_QUOTA_BYTES).toBe(2 * 1024 * 1024 * 1024);
    expect(rpc).toHaveBeenCalledWith('user_storage_bytes', { p_user_id: 'u1' });
  });

  it('honors STORAGE_QUOTA_BYTES and clamps percent at 100', async () => {
    const { service } = buildService({ STORAGE_QUOTA_BYTES: String(1024) }, 2048);
    const q = await service.getQuota('u1');
    expect(q.limitBytes).toBe(1024);
    expect(q.percent).toBe(100);
  });

  it('falls back to the default on garbage config and null sums', async () => {
    const { service } = buildService({ STORAGE_QUOTA_BYTES: 'nope' }, null);
    const q = await service.getQuota('u1');
    expect(q).toEqual({ usedBytes: 0, limitBytes: DEFAULT_QUOTA_BYTES, percent: 0 });
  });

  it('assertFits passes under quota and throws 413 over it', async () => {
    const { service } = buildService({}, 100);
    await expect(service.assertFits('u1', 50)).resolves.toMatchObject({ usedBytes: 100 });

    const full = buildService({}, DEFAULT_QUOTA_BYTES - 10);
    const err = await full.service.assertFits('u1', 100).catch((e) => e);
    expect(err).toBeInstanceOf(HttpException);
    expect(err.getStatus()).toBe(413);
    expect(err.message).toContain('Storage full');
  });

  it('propagates RPC failures', async () => {
    const { service } = buildService({}, null, { message: 'db down' });
    await expect(service.getQuota('u1')).rejects.toBeTruthy();
  });
});
