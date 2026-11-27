/**
 * Extract text from a PDF/DOCX via the backend file-extraction endpoint.
 *
 * uploadAsync-first: expo-file-system streams multipart bodies straight
 * from disk, which is the reliable path on native for `content://` URIs
 * (the system picker + camera both hand those out) and big files — plain
 * fetch+FormData XHRs are flaky there and can OOM on large reads. Falls
 * back to fetch+FormData when uploadAsync is unavailable (web) or throws.
 *
 * Throws on HTTP rejection or empty extraction so callers can show the
 * backend's specific reason (password-protected, scanned image, too big).
 */
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { BACKEND_URL } from './api-config';

// expo-file-system v19 re-exports uploadAsync at the package root but NOT the
// FileSystemUploadType enum (legacy). MULTIPART = 1 is a stable native
// contract (BINARY_CONTENT = 0).
const UPLOAD_TYPE_MULTIPART = 1;

export interface ExtractedDoc {
  text: string;
  wordCount: number;
}

function parseExtractBody(body: string, status: number): ExtractedDoc {
  // Gateway timeout: nginx cut the request off mid-processing (scanned PDF
  // OCR can run minutes). The 504 body is plain text, so fail before the
  // JSON parse with a reason the student can act on.
  if (status === 504) {
    throw new Error('The document took too long to process on the server. Scanned PDFs can take a few minutes — please try again.');
  }
  let data: any = null;
  try {
    data = JSON.parse(body);
  } catch {
    throw new Error(`Text extraction failed (${status})`);
  }
  if (status >= 400 || data?.success === false) {
    const reason =
      typeof data?.message === 'string' && data.message.trim().length > 0
        ? data.message
        : `Text extraction failed (${status})`;
    throw new Error(reason);
  }
  const text = String(data?.data?.extractedText || '').trim();
  if (!text) throw new Error('No text could be extracted from this file.');
  const wordCount = Number(data?.data?.wordCount || 0);
  return { text, wordCount };
}

/** Network-level failures carry no server context ("Failed to fetch" on web,
 * "Network request failed" on RN) — usually a proxy timeout mid-OCR on a
 * scanned PDF or the client being offline. Map to something actionable. */
function rethrowFriendly(e: unknown): never {
  const message = e instanceof Error ? e.message : String(e ?? '');
  if (/failed to fetch|network request failed|network error/i.test(message)) {
    throw new Error(
      'The document service is unreachable or took too long to respond. Scanned PDFs can take a few minutes to read — check your connection and try again.',
    );
  }
  throw e instanceof Error ? e : new Error(message || 'Text extraction failed');
}

async function extractViaUploadAsync(
  uri: string,
  fileName: string,
  mimeType: string,
): Promise<ExtractedDoc> {
  const uploadAsync = (FileSystem as any)?.uploadAsync;
  if (typeof uploadAsync !== 'function') throw new Error('uploadAsync unavailable');
  let res: any;
  try {
    res = await uploadAsync(`${BACKEND_URL}/file-extraction/extract-text`, uri, {
      httpMethod: 'POST',
      uploadType: UPLOAD_TYPE_MULTIPART,
      fieldName: 'file',
      mimeType,
      headers: { Accept: 'application/json' },
      parameters: { fileName },
    });
  } catch (e) {
    rethrowFriendly(e);
  }
  return parseExtractBody(String(res?.body ?? ''), Number(res?.status ?? 0));
}

export async function extractTextFromFile(
  uri: string,
  fileName: string,
  mimeType: string,
  opts: { webFile?: File | Blob | null } = {},
): Promise<ExtractedDoc> {
  // Web: caller hands us the real File/Blob (expo-document-picker exposes it
  // as asset.file) — plain fetch multipart is correct there.
  if (Platform.OS === 'web' || opts.webFile) {
    // Some callers only have the picker's blob:/data: URI. Resolve it to
    // bytes on web; browsers serialize the native { uri, name, type } shape
    // as a text field, leaving Multer with no uploaded file.
    let webFile = opts.webFile;
    if (!webFile) {
      const fileResponse = await fetch(uri);
      if (!fileResponse.ok) throw new Error('Could not read the selected file. Please select it again.');
      webFile = await fileResponse.blob();
    }
    const formData = new FormData();
    formData.append('file', webFile, fileName);
    let response: Response;
    try {
      response = await fetch(`${BACKEND_URL}/file-extraction/extract-text`, {
        method: 'POST',
        body: formData,
      });
    } catch (e) {
      rethrowFriendly(e);
    }
    return parseExtractBody(await response.text(), response.status);
  }
  // Native: stream from disk first; fall back to XHR multipart on failure.
  try {
    return await extractViaUploadAsync(uri, fileName, mimeType);
  } catch (e) {
    if (String((e as Error)?.message || '').includes('uploadAsync unavailable')) throw e;
    const formData = new FormData();
    formData.append('file', { uri, name: fileName, type: mimeType } as any);
    let response: Response;
    try {
      response = await fetch(`${BACKEND_URL}/file-extraction/extract-text`, {
        method: 'POST',
        body: formData,
      });
    } catch (e2) {
      rethrowFriendly(e2);
    }
    return parseExtractBody(await response.text(), response.status);
  }
}
