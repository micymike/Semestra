import sharp from 'sharp';
import { buildWrap } from './wrap-story';
import { escapeSvg, renderWrapPng, wrapShareSvg } from './wrap-image';
import { WrapController } from './wrap.controller';

const snapshot = buildWrap({ visits: { count: 38, firstAt: null }, notes: { count: 12, firstAt: null }, messages: { count: 5, firstAt: null }, podcasts: { count: 0, firstAt: null } }, new Date('2026-12-05T09:00:00Z'));
describe('Wrap PNG export', () => {
  it.each([[false, 1920], [true, 1080]])('renders a real PNG at the requested dimensions', async (square, height) => {
    const bytes = await renderWrapPng(snapshot, square as boolean);
    const meta = await sharp(bytes).metadata();
    expect(meta.format).toBe('png'); expect(meta.width).toBe(1080); expect(meta.height).toBe(height);
    expect(bytes.byteLength).toBeLessThan(5_000_000);
  });
  it('escapes markup and omits private identity and provenance', () => {
    expect(escapeSvg(String.fromCharCode(60) + 'script a="x">&' + String.fromCharCode(39) + '</script>')).toBe('&lt;script a=&quot;x&quot;&gt;&amp;&apos;&lt;/script&gt;');
    const svg = wrapShareSvg({ ...snapshot, privateTitle: 'PRIVATE TITLE', owner: 'SECRET USER' } as any);
    expect(svg).not.toContain('PRIVATE TITLE'); expect(svg).not.toContain('SECRET USER'); expect(svg).not.toContain('firstAt');
    expect(svg).toContain('2026 so far');
  });
  it('rejects unexpected image formats', async () => {
    const service = { getSnapshot: jest.fn() };
    const controller = new WrapController(service as any);
    await expect(controller.share('Bearer token', 'svg', {} as any)).rejects.toThrow('Choose portrait or square.');
    expect(service.getSnapshot).not.toHaveBeenCalled();
  });
  it('exports an authenticated image without a public URL', async () => {
    const service = { getSnapshot: jest.fn().mockResolvedValue(snapshot) };
    const controller = new WrapController(service as any);
    const res = { setHeader: jest.fn(), send: jest.fn() };
    await controller.share('Bearer token', 'square', res as any);
    expect(service.getSnapshot).toHaveBeenCalledWith('Bearer token');
    expect(res.setHeader).toHaveBeenCalledWith('Content-Type', 'image/png');
    expect(Buffer.isBuffer(res.send.mock.calls[0][0])).toBe(true);
  });
});
