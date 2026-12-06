import * as Sharing from 'expo-sharing';
import { deliverFile } from './file-delivery';
import type { Deliverable } from './file-delivery.types';

/** Do not report a cache-only write as a successful native share. */
export async function deliverWrapFile(file: Deliverable): Promise<string> {
  if (!(await Sharing.isAvailableAsync())) throw new Error('File sharing is unavailable on this device.');
  return deliverFile(file);
}
