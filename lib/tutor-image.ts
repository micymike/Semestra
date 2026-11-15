/**
 * Tutor image handling — compress photos/screenshots before they enter a
 * vision request. Full-resolution camera photos are megabytes of base64;
 * capping at 1280px keeps diagrams legible while cutting payloads ~50x.
 *
 * Web uses canvas (always available). Native prefers expo-image-manipulator
 * when installed (optional dependency — resolved lazily so the app works
 * without it) and falls back to raw base64 with an 8MB size guard.
 */

import { Platform } from 'react-native';

export const TUTOR_IMAGE_MAX_DIMENSION = 1280;
export const TUTOR_IMAGE_QUALITY = 0.85;
// Raw-fallback ceiling: beyond this the request would likely fail or crawl.
const MAX_RAW_BYTES = 8 * 1024 * 1024;

/**
 * Remote images are served through Cloudflare, which can hold a stale cached
 * copy of an object (e.g. headers from a past misconfiguration that omitted
 * CORS headers). A constant cache-busting query key routes fetches to a clean
 * edge entry; local URIs (file://, blob:, data:) are left untouched. Every
 * cross-origin image load — XHR and canvas <img> alike — must go through
 * this, otherwise the browser blocks the load and vision sends go out blind.
 */
export function withStaleEdgeBypass(uri: string): string {
  return /^https?:\/\//i.test(uri) && !/[?&]semestra-cors=1(?:&|$)/.test(uri)
    ? `${uri}${uri.includes("?") ? "&" : "?"}semestra-cors=1`
    : uri;
}

export async function uriToBase64DataUrl(uri: string): Promise<string> {
  const fetchUri = withStaleEdgeBypass(uri);
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.responseType = 'blob';
    xhr.onload = () => {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === 'string') resolve(reader.result);
        else reject(new Error('FileReader did not return a string'));
      };
      reader.onerror = () => reject(new Error('FileReader error'));
      reader.readAsDataURL(xhr.response);
    };
    xhr.onerror = () => reject(new Error('XHR error loading file URI'));
    xhr.open('GET', fetchUri);
    xhr.send();
  });
}

async function compressOnWeb(
  uri: string,
  maxDimension: number,
  quality: number,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const img: HTMLImageElement = document.createElement('img');
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      let width: number = img.naturalWidth || img.width;
      let height: number = img.naturalHeight || img.height;
      if (width > maxDimension || height > maxDimension) {
        const ratio = Math.min(maxDimension / width, maxDimension / height);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
      }
      const canvas: HTMLCanvasElement = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context not available'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => reject(new Error('Failed to load image for compression'));
    // Bypass any stale Cloudflare edge entry cached without CORS headers —
    // without this the cross-origin <img> load is blocked on reloaded chats.
    img.src = withStaleEdgeBypass(uri);
  });
}

async function compressOnNative(
  uri: string,
  maxDimension: number,
  quality: number,
): Promise<string | null> {
  let ImageManipulator: {
    manipulateAsync: (
      uri: string,
      actions: { resize?: { width?: number; height?: number } }[],
      options?: { compress?: number; format?: unknown; base64?: boolean },
    ) => Promise<{ base64?: string }>;
  } | null = null;
  try {
    // Optional dependency — the app works without it (raw fallback below).
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    ImageManipulator = require('expo-image-manipulator');
  } catch {
    return null;
  }
  if (!ImageManipulator?.manipulateAsync) return null;
  const result = await ImageManipulator.manipulateAsync(
    uri,
    [{ resize: { width: maxDimension } }],
    { compress: quality, base64: true },
  );
  if (!result?.base64) return null;
  return `data:image/jpeg;base64,${result.base64}`;
}

/**
 * Compress an image URI to a data URL suitable for the vision endpoint.
 * Throws `IMAGE_TOO_LARGE` when the raw fallback exceeds the size guard —
 * callers should surface a friendly "pick a smaller photo" message.
 */
export async function compressImageToDataUrl(
  uri: string,
  maxDimension = TUTOR_IMAGE_MAX_DIMENSION,
  quality = TUTOR_IMAGE_QUALITY,
): Promise<string> {
  if (Platform.OS === 'web') {
    return compressOnWeb(uri, maxDimension, quality);
  }
  try {
    const compressed = await compressOnNative(uri, maxDimension, quality);
    if (compressed) return compressed;
  } catch (e) {
    console.warn('[TutorImage] Native compression failed, using raw image:', e);
  }
  const dataUrl = await uriToBase64DataUrl(uri);
  const approxBytes = Math.ceil(dataUrl.length * 0.75);
  if (approxBytes > MAX_RAW_BYTES) {
    throw new Error('IMAGE_TOO_LARGE');
  }
  return dataUrl;
}
