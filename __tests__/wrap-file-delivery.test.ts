jest.mock('expo-sharing', () => ({ isAvailableAsync: jest.fn() }));
jest.mock('@/lib/file-delivery', () => ({ deliverFile: jest.fn() }));
import * as Sharing from 'expo-sharing';
import { deliverFile } from '@/lib/file-delivery';
import { deliverWrapFile } from '@/lib/wrap-file-delivery';

const file = { kind: 'bytes' as const, bytes: new Uint8Array([1]), fileName: 'wrap.png', mimeType: 'image/png', dialogTitle: 'Your Wrap' };
beforeEach(() => jest.clearAllMocks());
it('uses normal native file delivery when sharing is supported', async () => {
  (Sharing.isAvailableAsync as jest.Mock).mockResolvedValue(true);
  (deliverFile as jest.Mock).mockResolvedValue('file:///wrap.png');
  expect(await deliverWrapFile(file)).toBe('file:///wrap.png');
  expect(deliverFile).toHaveBeenCalledWith(file);
});
it('does not silently claim success for an unsupported share sheet', async () => {
  (Sharing.isAvailableAsync as jest.Mock).mockResolvedValue(false);
  await expect(deliverWrapFile(file)).rejects.toThrow('File sharing is unavailable');
  expect(deliverFile).not.toHaveBeenCalled();
});
