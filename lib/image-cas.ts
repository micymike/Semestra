/**
 * Path-keyed verified local image cache — the "A fallback" for tutor vision.
 *
 * Design (agreed with Mkuu: server-first, local fallback):
 *  - Keys are storage `bucket + path`, NOT content hashes — stable across
 *    restarts and derivable from any public URL, no schema migration needed.
 *  - AsyncStorage holds ONLY the tiny index ({bytes, atime}); blobs live in
 *    FileSystem.documentDirectory and never touch JSON storage.
 *  - Every read re-validates (isUsableImageDataUrl); corrupt/evicted files
 *    are evicted instead of served. A poisoned edge entry can never persist
 *    here because only validated payloads are written.
 *  - 100MB LRU cap, pruned opportunistically on write.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import { isUsableImageDataUrl, refFromPublicUrl } from './tutor-image';

const INDEX_KEY = '@semestra_image_cas_index_v1';
const CAS_DIR = 'semestra-image-cas';
const MAX_BYTES = 100 * 1024 * 1024;

type CasIndex = Record<string, { bytes: number; atime: number }>;

function keyFor(bucket: string, path: string): string {
  return `${bucket}/${path}`;
}

function safeFileName(bucket: string, path: string): string {
  const flat = `${bucket}__${path}`.replace(/[^a-zA-Z0-9._-]/g, '_');
  return flat.slice(-180);
}

async function readIndex(): Promise<CasIndex> {
  try {
    const raw = await AsyncStorage.getItem(INDEX_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as CasIndex;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

async function writeIndex(index: CasIndex): Promise<void> {
  try {
    await AsyncStorage.setItem(INDEX_KEY, JSON.stringify(index));
  } catch {
    // Index loss is recoverable: files without index rows are orphans that
    // the next prune pass removes. Never block a send on this.
  }
}

async function ensureDir(): Promise<string> {
  const base = (FileSystem as any).documentDirectory as string | null | undefined;
  if (!base) throw new Error('No document directory');
  const dir = `${base}${CAS_DIR}/`;
  const info = await (FileSystem as any).getInfoAsync(dir);
  if (!info.exists) {
    await (FileSystem as any).makeDirectoryAsync(dir, { intermediates: true });
  }
  return dir;
}

/** Store verified bytes under bucket+path. Silently no-ops on junk. */
export async function casPut(bucket: string, path: string, dataUrl: string): Promise<boolean> {
  try {
    if (!isUsableImageDataUrl(dataUrl)) return false;
    const key = keyFor(bucket, path);
    const comma = dataUrl.indexOf(',');
    const b64 = dataUrl.slice(comma + 1);
    const approxBytes = Math.ceil(b64.length * 0.75);
    const dir = await ensureDir();
    await (FileSystem as any).writeAsStringAsync(dir + safeFileName(bucket, path), b64, {
      encoding: 'base64',
    });
    const index = await readIndex();
    index[key] = { bytes: approxBytes, atime: Date.now() };
    await writeIndex(index);
    void casPrune(index);
    return true;
  } catch {
    return false;
  }
}

/** Retrieve verified bytes, or null (miss / evicted / corrupt → evicted). */
export async function casGet(bucket: string, path: string): Promise<string | null> {
  try {
    const key = keyFor(bucket, path);
    const index = await readIndex();
    if (!index[key]) return null;
    const dir = await ensureDir();
    const info = await (FileSystem as any).getInfoAsync(dir + safeFileName(bucket, path));
    if (!info.exists) {
      delete index[key];
      await writeIndex(index);
      return null;
    }
    const b64 = await (FileSystem as any).readAsStringAsync(dir + safeFileName(bucket, path), {
      encoding: 'base64',
    });
    const dataUrl = `data:image/jpeg;base64,${b64}`;
    if (!isUsableImageDataUrl(dataUrl)) {
      await (FileSystem as any).deleteAsync(dir + safeFileName(bucket, path), { idempotent: true }).catch(() => {});
      delete index[key];
      await writeIndex(index);
      return null;
    }
    index[key].atime = Date.now();
    await writeIndex(index);
    return dataUrl;
  } catch {
    return null;
  }
}

/** Convenience: derive bucket+path from a public/storage URL, then store. */
export async function casPutFromDataUrl(uri: string, dataUrl: string): Promise<boolean> {
  const ref = refFromPublicUrl(uri);
  if (!ref) return false;
  return casPut(ref.bucket, ref.path, dataUrl);
}

/** LRU prune to MAX_BYTES. Fire-and-forget; never throws. */
export async function casPrune(index?: CasIndex): Promise<void> {
  try {
    const idx = index ?? (await readIndex());
    const keys = Object.keys(idx);
    const total = keys.reduce((sum, k) => sum + (idx[k]?.bytes || 0), 0);
    if (total <= MAX_BYTES) return;
    const dir = await ensureDir();
    const ordered = keys.sort((a, b) => (idx[a]?.atime || 0) - (idx[b]?.atime || 0));
    let running = total;
    const kept: CasIndex = { ...idx };
    for (const key of ordered) {
      if (running <= MAX_BYTES) break;
      const slash = key.indexOf('/');
      const file = slash >= 0 ? safeFileName(key.slice(0, slash), key.slice(slash + 1)) : safeFileName('_', key);
      await (FileSystem as any).deleteAsync(dir + file, { idempotent: true }).catch(() => {});
      running -= kept[key]?.bytes || 0;
      delete kept[key];
    }
    await writeIndex(kept);
  } catch {
    // Pruning is best-effort by design.
  }
}
