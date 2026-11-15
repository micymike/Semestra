import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { BACKEND_URL } from './api-config';

export interface SmartUploadAsset {
  uri: string;
  name: string;
  mimeType?: string;
  size?: number;
  /** Web only: the real File/Blob from the picker. */
  file?: File | Blob | null;
}

export interface SmartUploadUnit {
  id: string;
  name: string;
  code?: string;
}

export interface SmartRouteSuggestion {
  fileName: string;
  unitId: string | null;
  unitName: string | null;
  unitCode?: string;
  confidence: number;
  reason: string;
  needsReview: boolean;
}

export interface SmartRoute extends SmartRouteSuggestion {
  fileUri?: any;
  fileType?: string;
  fileSize?: number;
}

export interface SmartUploadFileError {
  fileName: string;
  error: string;
}

export interface SmartRoutingResult {
  routes: SmartRoute[];
  errors: SmartUploadFileError[];
  cancelled: boolean;
}

export interface SmartRoutingOptions {
  accessToken: string;
  userId?: string;
  onStage?: (label: string) => void;
  /** Overall cancel (wired to the modal Cancel button). Checked between files; aborts the in-flight file too. */
  signal?: AbortSignal;
  /** Defaults to Platform.OS; override for tests. */
  platform?: 'web' | 'native';
  perFileTimeoutMs?: number;
}

const PER_FILE_TIMEOUT_MS = 180_000;
// Above this size the server-side text extraction alone can take minutes —
// the stage label says so honestly instead of spinning silently.
const LARGE_FILE_BYTES = 25 * 1024 * 1024;
// expo-file-system v19 re-exports uploadAsync at the package root but NOT the
// FileSystemUploadType enum (legacy). MULTIPART = 1 is a stable native
// contract (BINARY_CONTENT = 0); passing undefined would send BINARY and the
// server would see no file at all.
const UPLOAD_TYPE_MULTIPART = 1;

function parseRouteBody(status: number, rawBody: string): any {
  let data: any = null;
  try {
    data = JSON.parse(rawBody);
  } catch {
    // A 413 (too large) or proxy error comes back as HTML, not JSON.
    throw new Error(
      status === 413
        ? 'Server refused the file (too large). Try a smaller file.'
        : `Server error (${status}). Please try again.`,
    );
  }
  if (status < 200 || status >= 300 || !data?.success) {
    throw new Error(data?.error || data?.message || `Routing failed (${status})`);
  }
  return data;
}

function stageLabel(index: number, total: number, asset: SmartUploadAsset): string {
  const base =
    total > 1 ? `Analyzing file ${index + 1} of ${total}: ${asset.name}` : 'Analyzing files and routing to units...';
  if ((asset.size ?? 0) > LARGE_FILE_BYTES) {
    return `${base}\nLarge file — reading it may take a few minutes. You can cancel anytime.`;
  }
  return base;
}

class UserCancelled extends Error {}

/**
 * Native routing upload. Runs on the native thread via expo-file-system —
 * pushing a 70MB file through the JS bridge (fetch + FormData) freezes the
 * app to a black screen and ends in an ANR. Uses an upload task when
 * available so Cancel/timeout can abort mid-flight.
 */
async function routeOneNative(
  asset: SmartUploadAsset,
  unitsPayload: string,
  userId: string,
  accessToken: string,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<{ routes: SmartRouteSuggestion[]; errors: SmartUploadFileError[] }> {
  const url = `${BACKEND_URL}/file-extraction/smart-route`;
  const options = {
    httpMethod: 'POST',
    uploadType: UPLOAD_TYPE_MULTIPART as any,
    fieldName: 'files',
    parameters: { units: unitsPayload, userId },
    headers: { Authorization: `Bearer ${accessToken}` },
  };
  const createTask = (FileSystem as any)?.createUploadTask;
  if (typeof createTask !== 'function') {
    // Fallback: no mid-flight cancel, but still off the JS thread.
    const res = await (FileSystem as any).uploadAsync(url, asset.uri, options);
    const data = parseRouteBody(res.status, String(res.body ?? ''));
    return { routes: data.routes || [], errors: Array.isArray(data.errors) ? data.errors : [] };
  }

  const task = createTask(url, asset.uri, options);
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    try {
      task?.cancelAsync?.();
    } catch {
      // Already finished — the result below wins.
    }
  }, timeoutMs);
  const onAbort = () => {
    try {
      task?.cancelAsync?.();
    } catch {
      // Already finished — the cancelled flag below still stops the batch.
    }
  };
  if (signal) {
    if (signal.aborted) throw new UserCancelled('cancelled');
    signal.addEventListener('abort', onAbort);
  }
  try {
    const res = await task.uploadAsync();
    const data = parseRouteBody(res.status, String(res.body ?? ''));
    return { routes: data.routes || [], errors: Array.isArray(data.errors) ? data.errors : [] };
  } catch (err: any) {
    if (signal?.aborted && !timedOut) throw new UserCancelled('cancelled');
    if (timedOut) throw new Error('Routing timed out (file too large or server busy)');
    throw err;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

async function routeOneWeb(
  asset: SmartUploadAsset,
  unitsPayload: string,
  userId: string,
  accessToken: string,
  timeoutMs: number,
  signal?: AbortSignal,
): Promise<{ routes: SmartRouteSuggestion[]; errors: SmartUploadFileError[] }> {
  if (!asset.file) {
    throw new Error('Browser did not provide file data. Please pick the file again.');
  }
  const formData = new FormData();
  formData.append('files', asset.file, asset.name);
  formData.append('units', unitsPayload);
  formData.append('userId', userId);
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) throw new UserCancelled('cancelled');
    signal.addEventListener('abort', onAbort);
  }
  try {
    const response = await fetch(`${BACKEND_URL}/file-extraction/smart-route`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
      body: formData,
      signal: controller.signal,
    });
    const data = parseRouteBody(response.status, await response.text());
    return { routes: data.routes || [], errors: Array.isArray(data.errors) ? data.errors : [] };
  } catch (err: any) {
    if (signal?.aborted && !timedOut) throw new UserCancelled('cancelled');
    if (err?.name === 'AbortError' || timedOut) {
      throw new Error('Routing timed out (file too large or server busy)');
    }
    throw err;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

/**
 * Route each file to its best unit, one file per request: a single giant
 * multipart keeps the server extracting serially for minutes with zero UI
 * feedback, and one bad file can't kill the whole batch. Per-file failures
 * are collected (not thrown) so partial batches still return routes.
 */
export async function routeSmartUploadFiles(
  assets: SmartUploadAsset[],
  units: SmartUploadUnit[],
  opts: SmartRoutingOptions,
): Promise<SmartRoutingResult> {
  const platform = opts.platform ?? (Platform.OS === 'web' ? 'web' : 'native');
  const timeoutMs = opts.perFileTimeoutMs ?? PER_FILE_TIMEOUT_MS;
  const userId = opts.userId || '';
  const unitsPayload = JSON.stringify(units.map((u) => ({ id: u.id, name: u.name, code: u.code })));
  const routes: SmartRoute[] = [];
  const errors: SmartUploadFileError[] = [];

  for (let i = 0; i < assets.length; i++) {
    if (opts.signal?.aborted) return { routes, errors, cancelled: true };
    const asset = assets[i];
    opts.onStage?.(stageLabel(i, assets.length, asset));
    // Yield so the stage label paints before the next blocking hop.
    await new Promise((r) => setTimeout(r, 0));
    try {
      const { routes: fileRoutes, errors: fileErrors } =
        platform === 'web'
          ? await routeOneWeb(asset, unitsPayload, userId, opts.accessToken, timeoutMs, opts.signal)
          : await routeOneNative(asset, unitsPayload, userId, opts.accessToken, timeoutMs, opts.signal);
      for (const r of fileRoutes) {
        // Single-file request, so the response belongs to this asset — match
        // by fileName defensively, fall back to the current asset (never a
        // blind assets[0], which mis-paired files when the backend skipped one).
        const pairByName = r.fileName === asset.name;
        routes.push({
          ...r,
          fileName: pairByName ? r.fileName : asset.name,
          fileUri: platform === 'web' ? asset.file : asset.uri,
          fileType: asset.mimeType,
          fileSize: asset.size,
        });
      }
      errors.push(...fileErrors);
    } catch (err: any) {
      if (err instanceof UserCancelled || opts.signal?.aborted) return { routes, errors, cancelled: true };
      errors.push({ fileName: asset.name, error: err?.message || 'Routing failed' });
    }
  }
  return { routes, errors, cancelled: false };
}
