import { BadRequestException, HttpException } from '@nestjs/common';
import { ImageService, resolveImageConfig } from './image.service';

const REAL_FETCH = global.fetch;

function configWith(values: Record<string, string | undefined>) {
  return { get: jest.fn((key: string) => values[key]) } as any;
}

function createFakeSupabase() {
  const rows: any[] = [];
  const fake: any = {
    rows,
    from: (table: string) => {
      if (table !== 'image_generations') throw new Error(`unexpected table ${table}`);
      const st: any = { op: null, payload: null, filters: [] as Array<[string, any]> };
      const match = (r: any) => st.filters.every(([k, v]: any) => r[k] === v);
      const b: any = {
        insert: (p: any) => {
          st.op = 'insert';
          st.payload = p;
          return b;
        },
        select: () => {
          if (!st.op) st.op = 'select';
          return b;
        },
        eq: (k: string, v: any) => {
          st.filters.push([k, v]);
          return b;
        },
        order: () => b,
        limit: () => b,
        single: async () => {
          const row = { id: `img-${rows.length + 1}`, created_at: new Date().toISOString(), ...st.payload };
          rows.push(row);
          return { data: row, error: null };
        },
        then: (res: any, rej: any) =>
          Promise.resolve({ data: rows.filter(match), error: null }).then(res, rej),
      };
      return b;
    },
  };
  return fake;
}

function buildService(fake: any, values: Record<string, string | undefined> = {}) {
  const incrementRateLimit = jest.fn(async () => 1);
  const incrementDailyCount = jest.fn(async () => 1);
  const getDailyCount = jest.fn(async () => 0);
  const uploadFile = jest.fn(async () => ({ publicUrl: 'https://r2/visual.png', key: 'k' }));
  const service = new ImageService(
    configWith(values),
    { incrementRateLimit, incrementDailyCount, getDailyCount } as any,
    { uploadFile } as any,
    { getClient: () => fake } as any,
  );
  return { service, incrementRateLimit, incrementDailyCount, getDailyCount, uploadFile };
}

function mockFetchOnce(status: number, body: any) {
  (global.fetch as jest.Mock).mockResolvedValueOnce({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  });
}

const PNG_B64 = Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64');
const KEY_ENV = { EXPO_PUBLIC_AZURE_API_KEY: 'az-key' };

describe('resolveImageConfig', () => {
  it('prefers dedicated image vars, else the shared Azure key + FLUX defaults', () => {
    const dedicated = resolveImageConfig(
      configWith({ AZURE_IMAGE_API_KEY: 'ik', AZURE_IMAGE_ENDPOINT: 'https://x/v1/', AZURE_IMAGE_DEPLOYMENT: 'Other' }),
    );
    expect(dedicated).toEqual({ key: 'ik', endpoint: 'https://x/v1', deployment: 'Other' });

    const shared = resolveImageConfig(configWith(KEY_ENV));
    expect(shared.key).toBe('az-key');
    expect(shared.endpoint).toBe('https://sasapay-ai.services.ai.azure.com/openai/v1');
    expect(shared.deployment).toBe('FLUX.1-Kontext-pro');
  });

  it('throws a setup error without any key', () => {
    expect(() => resolveImageConfig(configWith({}))).toThrow(/not set up/);
  });
});

describe('ImageService', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = jest.fn() as any;
  });

  afterAll(() => {
    global.fetch = REAL_FETCH;
  });

  it('validates prompt and size before any network', async () => {
    const fake = createFakeSupabase();
    const { service } = buildService(fake, KEY_ENV);
    await expect(service.generate('u1', '  ')).rejects.toThrow(BadRequestException);
    await expect(service.generate('u1', 'a plant cell', '999x999' as any)).rejects.toThrow(/size/);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('caps usage at 3 images per user per day', async () => {
    const fake = createFakeSupabase();
    const { service, incrementDailyCount } = buildService(fake, KEY_ENV);
    incrementDailyCount.mockResolvedValueOnce(4);
    await expect(service.generate('u1', 'a plant cell')).rejects.toThrow(/3 of today/);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('reports remaining daily quota', async () => {
    const fake = createFakeSupabase();
    const { service, getDailyCount } = buildService(fake, KEY_ENV);
    getDailyCount.mockResolvedValueOnce(2);
    await expect(service.quota('u1')).resolves.toEqual({ used: 2, limit: 3, remaining: 1 });
  });

  it('generates via FLUX, stores on R2, and persists the record', async () => {
    const fake = createFakeSupabase();
    const { service, uploadFile } = buildService(fake, KEY_ENV);
    mockFetchOnce(200, { data: [{ b64_json: PNG_B64 }] });

    const res = await service.generate('u1', 'Labeled plant cell diagram', '1792x1024');

    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toBe('https://sasapay-ai.services.ai.azure.com/openai/v1/images/generations');
    expect(init.headers.Authorization).toBe('Bearer az-key');
    const body = JSON.parse(init.body);
    expect(body).toMatchObject({
      model: 'FLUX.1-Kontext-pro',
      prompt: 'Labeled plant cell diagram',
      n: 1,
      size: '1792x1024',
      response_format: 'b64_json',
    });

    expect(uploadFile).toHaveBeenCalledTimes(1);
    const [buffer, opts] = (uploadFile.mock.calls as any[])[0] as [Buffer, any];
    expect(Buffer.isBuffer(buffer)).toBe(true);
    expect(buffer.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    expect(opts).toMatchObject({ unitId: 'course-visuals', contentType: 'image/png' });
    expect(opts.fileName).toMatch(/^visual_\d+\.png$/);

    expect(res).toMatchObject({
      id: 'img-1',
      prompt: 'Labeled plant cell diagram',
      imageUrl: 'https://r2/visual.png',
      size: '1792x1024',
    });
    expect(fake.rows).toHaveLength(1);
    expect(fake.rows[0]).toMatchObject({ user_id: 'u1', image_url: 'https://r2/visual.png' });
  });

  it('maps provider failures to student-safe messages', async () => {
    const fake = createFakeSupabase();
    const { service, uploadFile } = buildService(fake, KEY_ENV);

    mockFetchOnce(400, { error: { message: 'content policy' } });
    await expect(service.generate('u1', 'something odd')).rejects.toThrow(/classroom-safe/);

    mockFetchOnce(401, {});
    await expect(service.generate('u1', 'a plant cell')).rejects.toThrow(/invalid/);

    mockFetchOnce(200, { data: [] });
    await expect(service.generate('u1', 'a plant cell')).rejects.toThrow(/empty/);

    (global.fetch as jest.Mock).mockRejectedValueOnce(new Error('socket hangup'));
    await expect(service.generate('u1', 'a plant cell')).rejects.toThrow(/unreachable/);

    expect(uploadFile).not.toHaveBeenCalled();
    expect(fake.rows).toHaveLength(0);
  });

  it('lists only the owner images with mapped URLs', async () => {
    const fake = createFakeSupabase();
    fake.rows.push(
      { id: 'img-1', user_id: 'u1', prompt: 'a', image_url: 'https://r2/a.png', size: '1024x1024' },
      { id: 'img-2', user_id: 'other', prompt: 'b', image_url: 'https://r2/b.png', size: '1024x1024' },
    );
    const { service } = buildService(fake, KEY_ENV);
    const list = await service.listImages('u1');
    expect(list).toEqual([
      expect.objectContaining({ id: 'img-1', imageUrl: 'https://r2/a.png' }),
    ]);
  });
});
