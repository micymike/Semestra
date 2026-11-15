import { BadRequestException } from '@nestjs/common';
import { AiGatewayService } from './ai-gateway.service';

function configMock(values: Record<string, string | undefined>) {
  return { get: (key: string) => values[key] } as any;
}

function redisMock() {
  return {
    incrementRateLimit: jest.fn(() => Promise.resolve(1)),
    get: jest.fn(() => Promise.resolve(null)),
    set: jest.fn(() => Promise.resolve(undefined)),
  } as any;
}

const pngBytes = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const jpegBytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);

function supabaseMockWithStorage(blobs: Record<string, Buffer>) {
  return {
    getClient: () => ({
      storage: {
        from: (_bucket: string) => ({
          download: async (path: string) => {
            const hit = blobs[path];
            if (!hit) return { data: null, error: new Error('not found') };
            const bytes = new Uint8Array(hit);
            return { data: { arrayBuffer: async () => bytes.buffer } as unknown as Blob, error: null };
          },
        }),
      },
      from: () => ({
        select: () => ({
          eq: () => ({
            single: async () => ({ data: null }),
            maybeSingle: async () => ({ data: null }),
          }),
          order: () => ({ limit: () => ({ maybeSingle: async () => ({ data: null }) }) }),
        }),
      }),
    }),
  } as any;
}

function buildService(blobs: Record<string, Buffer> = {}) {
  return new AiGatewayService(
    configMock({ AZURE_API_KEY: 'k', AZURE_BASE_URL: 'https://x.openai.azure.com/openai/v1', AZURE_DEPLOYMENT_NAME: 'd' }),
    redisMock(),
    supabaseMockWithStorage(blobs),
  );
}

describe('resolveImageRefs (server-side vision)', () => {
  it('resolves your own chat image to an inline data part', async () => {
    const svc = buildService({ 'chat-images/u1/c1/a.jpg': pngBytes });
    const parts = await svc.resolveImageRefs('u1', [{ bucket: 'files', path: 'chat-images/u1/c1/a.jpg' }]);
    expect(parts).toHaveLength(1);
    expect(parts[0].type).toBe('image_url');
    expect(parts[0].image_url.url.startsWith('data:image/png;base64,')).toBe(true);
  });

  it('detects jpeg and caps at 3 refs', async () => {
    const svc = buildService({
      'chat-images/u1/c1/a.jpg': jpegBytes,
      'chat-images/u1/c1/b.jpg': jpegBytes,
      'chat-images/u1/c1/c.jpg': jpegBytes,
      'chat-images/u1/c1/d.jpg': jpegBytes,
    });
    const parts = await svc.resolveImageRefs('u1', [
      { bucket: 'files', path: 'chat-images/u1/c1/a.jpg' },
      { bucket: 'files', path: 'chat-images/u1/c1/b.jpg' },
      { bucket: 'files', path: 'chat-images/u1/c1/c.jpg' },
      { bucket: 'files', path: 'chat-images/u1/c1/d.jpg' },
    ]);
    expect(parts).toHaveLength(3);
    expect(parts[0].image_url.url.startsWith('data:image/jpeg;base64,')).toBe(true);
  });

  it("rejects another user's image (ownership via path scoping)", async () => {
    const svc = buildService({ 'chat-images/other/c1/a.jpg': pngBytes });
    await expect(
      svc.resolveImageRefs('u1', [{ bucket: 'files', path: 'chat-images/other/c1/a.jpg' }]),
    ).rejects.toThrow(/IMAGE_UNRESOLVED/);
  });

  it('rejects disallowed buckets and path traversal', async () => {
    const svc = buildService({ 'chat-images/u1/c1/a.jpg': pngBytes });
    await expect(
      svc.resolveImageRefs('u1', [{ bucket: 'secrets', path: 'chat-images/u1/c1/a.jpg' }]),
    ).rejects.toThrow(/IMAGE_UNRESOLVED/);
    await expect(
      svc.resolveImageRefs('u1', [{ bucket: 'files', path: 'chat-images/u1/../other/a.jpg' }]),
    ).rejects.toThrow(/IMAGE_UNRESOLVED/);
  });

  it('rejects non-image bytes and missing objects', async () => {
    const svc = buildService({ 'chat-images/u1/c1/evil.jpg': Buffer.from('<html>nope</html>') });
    await expect(
      svc.resolveImageRefs('u1', [{ bucket: 'files', path: 'chat-images/u1/c1/evil.jpg' }]),
    ).rejects.toThrow(/IMAGE_UNRESOLVED/);
    await expect(
      svc.resolveImageRefs('u1', [{ bucket: 'files', path: 'chat-images/u1/c1/gone.jpg' }]),
    ).rejects.toThrow(/IMAGE_UNRESOLVED/);
  });

  it('attachImageParts upgrades string content without dropping text', () => {
    const svc = buildService();
    const parts = [{ type: 'image_url' as const, image_url: { url: 'data:image/png;base64,AAA' } }];
    const out = (svc as any).attachImageParts(
      [{ role: 'user', content: 'what is this?' }],
      parts,
    );
    expect(out).toHaveLength(1);
    expect(out[0].content).toEqual([{ type: 'text', text: 'what is this?' }, ...parts]);
  });
});
