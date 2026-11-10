import { Linking, Platform } from 'react-native';
import * as FileSystemLegacy from 'expo-file-system/legacy';
import { supabase } from './supabase-client';
import { storage } from './storage';
import { r2FileUploadService } from './r2-file-upload';

/**
 * Google Drive import, riding the app's existing Supabase Google login.
 *
 * Why not a standalone OAuth client: Google's Web-application clients reject
 * custom-scheme redirect URIs (semestra://...), and native client types need
 * per-platform certificates. Supabase's Google login already works on both
 * apps, so Drive connect just re-runs it with the drive.readonly scope and
 * reads the Google access token from the session (provider_token).
 *
 * Trade-off: Supabase does not expose the provider refresh token, so the
 * Drive token lives ~1 hour. When it expires the student taps Reconnect
 * (their Google session is usually still alive, so it is one tap).
 */
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
const DRIVE_URL = 'https://www.googleapis.com/drive/v3';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
// Kill switch while Drive is under verification — one flag hides every
// entry point (My Notes, Study Documents, Vault) and blocks the service.
// Flip back to true to re-enable, no other changes needed.
export const GOOGLE_DRIVE_ENABLED = false;
const TOKEN_TS_KEY = '@semestra_google_drive_token_at';
// Google access tokens live ~1h; reconnect a little early.
const TOKEN_TTL_MS = 55 * 60 * 1000;
// Matches the backend ingest ceiling; bigger Drive files are skipped in-list.
const MAX_IMPORT_BYTES = 100 * 1024 * 1024;

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  modifiedTime: string;
  /** How we fetch the bytes: raw download vs Google-native export. */
  kind: 'binary' | 'gdoc' | 'gslides';
  importName: string;
  importMime: string;
  tooLarge: boolean;
}

const BINARY_MIMES: Record<string, string> = {
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.ms-powerpoint': '.ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
  'text/plain': '.txt',
  'text/markdown': '.md',
};

const EXPORT_MIMES: Record<string, { mime: string; ext: string; kind: 'gdoc' | 'gslides' }> = {
  'application/vnd.google-apps.document': {
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ext: '.docx',
    kind: 'gdoc',
  },
  'application/vnd.google-apps.presentation': {
    mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ext: '.pptx',
    kind: 'gslides',
  },
  // Sheets/drawings skipped v1: the extraction pipeline targets documents.
};

function isWeb(): boolean {
  return (
    Platform.OS === 'web' ||
    (typeof window !== 'undefined' && !!(window as any).location?.origin)
  );
}

function driveRedirectTo(): string {
  if (!isWeb()) return 'semestra://auth/callback';
  const origin =
    (typeof window !== 'undefined' && (window as any).location?.origin) ||
    (globalThis as any)?.location?.origin ||
    'https://app.semestra.co.ke';
  return `${origin}/auth/callback`;
}

export function toDriveFile(raw: any): DriveFile | null {
  const mimeType = String(raw?.mimeType || '');
  const name = String(raw?.name || 'Untitled');
  const size = Number(raw?.size || 0);
  const exp = EXPORT_MIMES[mimeType];
  if (exp) {
    const base = name.replace(/\.[^.]+$/, '');
    return {
      id: String(raw.id),
      name,
      mimeType,
      size,
      modifiedTime: String(raw?.modifiedTime || ''),
      kind: exp.kind,
      importName: `${base}${exp.ext}`,
      importMime: exp.mime,
      tooLarge: false,
    };
  }
  if (!BINARY_MIMES[mimeType]) return null;
  return {
    id: String(raw.id),
    name,
    mimeType,
    size,
    modifiedTime: String(raw?.modifiedTime || ''),
    kind: 'binary',
    importName: name,
    importMime: mimeType,
    tooLarge: size > MAX_IMPORT_BYTES,
  };
}

async function providerToken(): Promise<{ token: string; email?: string } | null> {
  const { data: { session } } = await supabase.auth.getSession();
  const token = (session as any)?.provider_token;
  if (typeof token !== 'string' || !token) return null;
  return { token, email: session?.user?.email ?? undefined };
}

async function tokenFresh(): Promise<boolean> {
  const at = await storage.getRawData<number>(TOKEN_TS_KEY);
  return typeof at === 'number' && Date.now() - at < TOKEN_TTL_MS;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function assertDriveEnabled(): void {
  if (!GOOGLE_DRIVE_ENABLED) {
    throw new Error('Google Drive is temporarily unavailable while we verify the integration.');
  }
}

export const GoogleDriveService = {
  /** Connected account, or null when never connected / token expired. */
  async status(): Promise<{ email?: string } | null> {
    if (!GOOGLE_DRIVE_ENABLED) return null;
    const found = await providerToken();
    if (!found || !(await tokenFresh())) return null;
    return { email: found.email };
  },

  /**
   * Connects (or reconnects) Drive. Native returns the account once the
   * browser round-trip lands; web redirects the whole page and returns
   * { redirecting: true } when the navigation hasn't unloaded us first.
   */
  async connect(opts?: {
    pollMs?: number;
    maxPolls?: number;
  }): Promise<{ email?: string } | { redirecting: true }> {
    assertDriveEnabled();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: driveRedirectTo(),
        skipBrowserRedirect: !isWeb(),
        scopes: DRIVE_SCOPE,
        queryParams: { access_type: 'offline', prompt: 'consent' },
      },
    });
    if (error) {
      const msg = error.message || '';
      if (/already (exists|registered)|duplicate|identity/i.test(msg)) {
        throw new Error(
          'That Google address is tied to a different login method. Drive connect needs a Google-based Semestra login for now.',
        );
      }
      throw new Error(msg || 'Google sign-in failed. Please try again.');
    }
    if (isWeb()) return { redirecting: true };
    if (!data?.url) throw new Error('No sign-in page returned. Please try again.');
    await Linking.openURL(data.url);

    const pollMs = opts?.pollMs ?? 2000;
    const maxPolls = opts?.maxPolls ?? 45;
    for (let i = 0; i < maxPolls; i++) {
      await sleep(pollMs);
      const found = await providerToken().catch(() => null);
      if (found) {
        await storage.saveRawData(TOKEN_TS_KEY, Date.now());
        return { email: found.email };
      }
    }
    throw new Error('Timed out waiting for Google. Finish the sign-in tab, then tap Connect again.');
  },

  async disconnect(): Promise<void> {
    const found = await providerToken().catch(() => null);
    await storage.saveRawData(TOKEN_TS_KEY, null);
    if (found) {
      fetch(REVOKE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: found.token }).toString(),
      }).catch(() => {});
    }
  },

  async accessToken(): Promise<string> {
    const found = await providerToken();
    if (!found || !(await tokenFresh())) {
      throw new Error('Reconnect Drive to continue.');
    }
    return found.token;
  },

  async listFiles(): Promise<DriveFile[]> {
    assertDriveEnabled();
    const token = await this.accessToken();
    const params = new URLSearchParams({
      q: 'trashed = false',
      fields: 'files(id,name,mimeType,size,modifiedTime)',
      pageSize: '50',
      orderBy: 'modifiedTime desc',
    });
    const res = await fetch(`${DRIVE_URL}/files?${params.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error('Could not list your Drive files.');
    const data = (await res.json()) as any;
    const files = Array.isArray(data?.files) ? data.files : [];
    return files
      .map(toDriveFile)
      .filter((f: DriveFile | null): f is DriveFile => f !== null);
  },

  downloadUrl(file: DriveFile): string {
    if (file.kind === 'binary') return `${DRIVE_URL}/files/${file.id}?alt=media`;
    const exp = EXPORT_MIMES[file.mimeType];
    return `${DRIVE_URL}/files/${file.id}/export?mimeType=${encodeURIComponent(exp.mime)}`;
  },

  /**
   * Downloads one Drive file for local use (personal notes path).
   * Web returns a Blob; native returns a cache-file uri the caller must clean up.
   */
  async fetchBytes(file: DriveFile): Promise<{ uri?: string; blob?: Blob; name: string; mime: string; cleanup: () => void }> {
    assertDriveEnabled();
    if (file.tooLarge) throw new Error('This file is over 100MB — too large to import.');
    const token = await this.accessToken();
    const url = this.downloadUrl(file);
    if (Platform.OS === 'web') {
      const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error(`Could not download "${file.name}".`);
      const blob = await res.blob();
      return { blob, name: file.importName, mime: file.importMime, cleanup: () => {} };
    }
    const dest = `${FileSystemLegacy.cacheDirectory}drive_${file.id}_${Date.now()}`;
    const dl = await FileSystemLegacy.downloadAsync(url, dest, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return {
      uri: dl.uri, name: file.importName, mime: file.importMime,
      cleanup: () => { FileSystemLegacy.deleteAsync(dest, { idempotent: true }).catch(() => {}); },
    };
  },

  /**
   * Downloads one Drive file and uploads it into the unit vault.
   * Native downloads on the native thread (never through the JS bridge).
   */
  async importFile(unitId: string, file: DriveFile): Promise<void> {
    const got = await this.fetchBytes(file);
    try {
      await r2FileUploadService.uploadFile(got.blob ?? got.uri!, {
        unitId,
        fileName: got.name,
        contentType: got.mime,
        category: 'NOTES',
        description: 'Imported from Google Drive',
      });
    } finally {
      got.cleanup();
    }
  },
};
