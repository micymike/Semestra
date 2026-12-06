import { downloadWrapFile } from '@/lib/wrap-file-delivery.web';

it('downloads the PNG directly even when the browser can share files', async () => {
  const originalDocument = global.document;
  const originalUrl = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  const click = jest.fn(); const remove = jest.fn(); const append = jest.fn();
  const link = { href: '', download: '', click, remove };
  jest.useFakeTimers();
  global.document = { createElement: jest.fn(() => link), body: { appendChild: append } } as any;
  URL.createObjectURL = jest.fn(() => 'blob:wrap'); URL.revokeObjectURL = jest.fn();
  try {
    expect(await downloadWrapFile({ kind: 'bytes', bytes: new Uint8Array([137, 80]), fileName: 'wrap.png', mimeType: 'image/png', dialogTitle: 'Your Wrap' })).toBe('wrap.png');
    expect(link.download).toBe('wrap.png'); expect(link.href).toBe('blob:wrap');
    expect(click).toHaveBeenCalled(); expect(remove).toHaveBeenCalled();
    jest.advanceTimersByTime(10000); expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:wrap');
  } finally { global.document = originalDocument; URL.createObjectURL = originalUrl; URL.revokeObjectURL = originalRevoke; jest.useRealTimers(); }
});
