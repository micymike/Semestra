jest.mock('react-native', () => ({ Platform: { OS: 'web' } }));

import {
  TUTOR_IMAGE_MAX_DIMENSION,
  TUTOR_IMAGE_QUALITY,
  compressImageToDataUrl,
  withStaleEdgeBypass,
} from '@/lib/tutor-image';

const REMOTE_JPG =
  'https://db.semestra.co.ke/storage/v1/object/public/files/chat-images/u1/c1/1794754421041.jpg';

describe('withStaleEdgeBypass', () => {
  it('routes a bare remote URL to a clean edge entry', () => {
    expect(withStaleEdgeBypass(REMOTE_JPG)).toBe(`${REMOTE_JPG}?semestra-cors=1`);
  });

  it('uses & when the URL already has a query string', () => {
    expect(withStaleEdgeBypass(`${REMOTE_JPG}?version=2`)).toBe(
      `${REMOTE_JPG}?version=2&semestra-cors=1`,
    );
  });

  it('leaves an already-bypassed URL untouched', () => {
    expect(withStaleEdgeBypass(`${REMOTE_JPG}?semestra-cors=1`)).toBe(
      `${REMOTE_JPG}?semestra-cors=1`,
    );
    expect(withStaleEdgeBypass(`${REMOTE_JPG}?version=2&semestra-cors=1`)).toBe(
      `${REMOTE_JPG}?version=2&semestra-cors=1`,
    );
  });

  it('leaves local URIs untouched', () => {
    expect(withStaleEdgeBypass('file:///cache/a.jpg')).toBe('file:///cache/a.jpg');
    expect(withStaleEdgeBypass('blob:https://app.semestra.co.ke/abc')).toBe(
      'blob:https://app.semestra.co.ke/abc',
    );
    expect(withStaleEdgeBypass('data:image/jpeg;base64,AAA')).toBe('data:image/jpeg;base64,AAA');
  });
});

describe('compressImageToDataUrl on web', () => {
  const realDocument = (global as any).document;
  let imgEl: any;
  let canvasEl: any;

  beforeEach(() => {
    imgEl = { crossOrigin: null as string | null, src: '', naturalWidth: 2000, naturalHeight: 1000 };
    canvasEl = {
      width: 0,
      height: 0,
      getContext: jest.fn().mockReturnValue({ drawImage: jest.fn() }),
      toDataURL: jest.fn().mockReturnValue('data:image/jpeg;base64,CANVAS'),
    };
    (global as any).document = {
      createElement: jest.fn((tag: string) => (tag === 'img' ? imgEl : canvasEl)),
    };
  });

  afterEach(() => {
    (global as any).document = realDocument;
  });

  it('loads remote images through the stale-edge bypass so CORS headers are present', async () => {
    const pending = compressImageToDataUrl(REMOTE_JPG);
    // img.src is assigned synchronously in the promise executor.
    expect(imgEl.crossOrigin).toBe('anonymous');
    expect(imgEl.src).toBe(`${REMOTE_JPG}?semestra-cors=1`);
    imgEl.onload();
    await expect(pending).resolves.toBe('data:image/jpeg;base64,CANVAS');
    expect(canvasEl.width).toBe(TUTOR_IMAGE_MAX_DIMENSION);
    expect(canvasEl.height).toBe(640);
    expect(canvasEl.toDataURL).toHaveBeenCalledWith('image/jpeg', TUTOR_IMAGE_QUALITY);
  });

  it('requests local URIs as-is', async () => {
    const pending = compressImageToDataUrl('blob:https://app.semestra.co.ke/abc');
    expect(imgEl.src).toBe('blob:https://app.semestra.co.ke/abc');
    imgEl.onload();
    await expect(pending).resolves.toBe('data:image/jpeg;base64,CANVAS');
  });

  it('rejects when the image cannot be loaded', async () => {
    const pending = compressImageToDataUrl(REMOTE_JPG);
    imgEl.onerror();
    await expect(pending).rejects.toThrow('Failed to load image for compression');
  });
});
