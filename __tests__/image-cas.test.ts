jest.mock('react-native', () => ({ Platform: { OS: 'web' } }));

jest.mock('expo-file-system/legacy', () => {
  const files = new Map<string, string>();
  return {
    __files: files,
    documentDirectory: 'file:///doc/',
    getInfoAsync: jest.fn(async (uri: string) => ({ exists: files.has(uri) })),
    makeDirectoryAsync: jest.fn(async () => {}),
    writeAsStringAsync: jest.fn(async (uri: string, data: string) => {
      files.set(uri, data);
    }),
    readAsStringAsync: jest.fn(async (uri: string) => {
      if (!files.has(uri)) throw new Error('missing');
      return files.get(uri);
    }),
    deleteAsync: jest.fn(async (uri: string) => {
      files.delete(uri);
    }),
  };
});

jest.mock('@react-native-async-storage/async-storage', () => {
  let store: Record<string, string> = {};
  return {
    __reset: () => { store = {}; },
    getItem: jest.fn(async (k: string) => store[k] ?? null),
    setItem: jest.fn(async (k: string, v: string) => { store[k] = v; }),
    removeItem: jest.fn(async (k: string) => { delete store[k]; }),
  };
});

import { refFromPublicUrl, isUsableImageDataUrl } from '@/lib/tutor-image';
import { casPut, casGet } from '@/lib/image-cas';

const B64 = 'A'.repeat(3000);
const GOOD = `data:image/jpeg;base64,${B64}`;

describe('refFromPublicUrl', () => {
  it('parses a public storage URL into bucket + path', () => {
    expect(
      refFromPublicUrl('https://db.semestra.co.ke/storage/v1/object/public/files/chat-images/u1/c1/a.jpg'),
    ).toEqual({ bucket: 'files', path: 'chat-images/u1/c1/a.jpg' });
  });

  it('strips query strings (cache-buster included)', () => {
    expect(
      refFromPublicUrl('https://db.semestra.co.ke/storage/v1/object/public/files/a/b.jpg?semestra-cors=1'),
    ).toEqual({ bucket: 'files', path: 'a/b.jpg' });
  });

  it('rejects traversal and non-storage or local URIs', () => {
    // Host is intentionally NOT restricted: the backend re-scopes every ref
    // to its own storage and the caller's chat-images/ prefix, so a foreign
    // host buys an attacker nothing.
    expect(refFromPublicUrl('https://evil.com/storage/v1/object/public/files/a.jpg')).toEqual({
      bucket: 'files',
      path: 'a.jpg',
    });
    expect(refFromPublicUrl('https://db.semestra.co.ke/storage/v1/object/public/files/../x.jpg')).toBeNull();
    expect(refFromPublicUrl('file:///cache/a.jpg')).toBeNull();
    expect(refFromPublicUrl('data:image/jpeg;base64,AAA')).toBeNull();
    expect(refFromPublicUrl(undefined)).toBeNull();
  });
});

describe('isUsableImageDataUrl', () => {
  it('accepts real payloads, rejects junk', () => {
    expect(isUsableImageDataUrl(GOOD)).toBe(true);
    expect(isUsableImageDataUrl('data:image/jpeg;base64,AAA')).toBe(false);
    expect(isUsableImageDataUrl('data:image/jpeg;base64,')).toBe(false);
    expect(isUsableImageDataUrl('<html>nope</html>')).toBe(false);
    expect(isUsableImageDataUrl(undefined)).toBe(false);
  });
});

describe('image CAS (server-first fallback store)', () => {
  it('round-trips verified bytes keyed by bucket+path', async () => {
    expect(await casPut('files', 'chat-images/u1/c1/a.jpg', GOOD)).toBe(true);
    expect(await casGet('files', 'chat-images/u1/c1/a.jpg')).toBe(GOOD);
  });

  it('refuses to store junk and misses on unknown keys', async () => {
    expect(await casPut('files', 'chat-images/u1/c1/j.jpg', 'data:image/jpeg;base64,AAA')).toBe(false);
    expect(await casGet('files', 'chat-images/u1/c1/nope.jpg')).toBeNull();
  });
});
