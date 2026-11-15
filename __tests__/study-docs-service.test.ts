jest.mock('react-native', () => ({ Platform: { OS: 'android' } }), { virtual: true });
jest.mock('@/lib/supabase-client', () => ({
  supabase: { auth: { getSession: jest.fn() } },
}));

jest.mock('expo-file-system/legacy', () => ({
  uploadAsync: jest.fn(),
}));

import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { supabase } from '@/lib/supabase-client';
import { StudyDocsService } from '@/lib/study-docs-service';
import { BACKEND_URL } from '@/lib/api-config';

const mockedGetSession = supabase.auth.getSession as unknown as jest.Mock;
const mockedUploadAsync = FileSystem.uploadAsync as unknown as jest.Mock;
const mockFetch = jest.fn();
global.fetch = mockFetch as any;

const DOC = {
  id: 'doc-1',
  title: 'Biology',
  status: 'ready',
  chunk_count: 4,
  processed_chunks: 4,
  char_count: 5000,
  created_at: '2026-11-06T00:00:00Z',
};

function okJson(body: any, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(body),
    json: async () => body,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  mockedGetSession.mockResolvedValue({ data: { session: { access_token: 'tok' } } });
});

describe('StudyDocsService', () => {
  it('lists documents with the bearer token', async () => {
    mockFetch.mockResolvedValueOnce(okJson([DOC]));
    const docs = await StudyDocsService.list();
    expect(docs).toEqual([DOC]);
    expect(mockFetch).toHaveBeenCalledWith(`${BACKEND_URL}/study-docs`, {
      headers: { Authorization: 'Bearer tok' },
    });
  });

  it('asks with documentId + question and returns citations', async () => {
    mockFetch.mockResolvedValueOnce(
      okJson({ answer: 'Plants absorb light [1].', citations: [{ n: 1, chunk_index: 4, excerpt: 'Chlorophyll…' }] }),
    );
    const res = await StudyDocsService.ask('doc-1', 'how do plants eat light?');
    expect(res.answer).toContain('[1]');
    expect(res.citations).toHaveLength(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe(`${BACKEND_URL}/study-docs/ask`);
    expect(JSON.parse(init.body)).toEqual({ documentId: 'doc-1', question: 'how do plants eat light?' });
  });

  it('surfaces the backend message on failure', async () => {
    mockFetch.mockResolvedValueOnce(okJson({ message: 'Still reading this document (3/10 chunks).' }, 400));
    await expect(StudyDocsService.ask('doc-1', 'hi there')).rejects.toThrow(/Still reading/);
  });

  it('throws when there is no session', async () => {
    mockedGetSession.mockResolvedValueOnce({ data: { session: null } });
    await expect(StudyDocsService.list()).rejects.toThrow('Not authenticated');
  });

  it('ingests on web via a direct multipart POST (no JSON bridge)', async () => {
    (Platform as any).OS = 'web';
    const file = new File(['fake-pdf-bytes'], 'bio.pdf', { type: 'application/pdf' });
    mockFetch.mockResolvedValueOnce(okJson({ ...DOC, status: 'processing' }));
    const res = await StudyDocsService.ingest({ uri: 'blob:bio', name: 'bio.pdf', file });
    expect(res.status).toBe('processing');
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe(`${BACKEND_URL}/study-docs/ingest`);
    expect(init.method).toBe('POST');
    expect(init.body).toBeInstanceOf(FormData);
  });

  it('ingests on native via the native upload thread', async () => {
    (Platform as any).OS = 'ios';
    mockedUploadAsync.mockResolvedValueOnce({
      status: 201,
      body: JSON.stringify({ ...DOC, status: 'processing' }),
    });
    const res = await StudyDocsService.ingest({ uri: 'file:///cache/bio.pdf', name: 'bio.pdf', file: null });
    expect(res.status).toBe('processing');
    const [url, uri, opts] = mockedUploadAsync.mock.calls[0];
    expect(url).toBe(`${BACKEND_URL}/study-docs/ingest`);
    expect(uri).toBe('file:///cache/bio.pdf');
    expect(opts.uploadType).toBe(1);
    expect(opts.fieldName).toBe('file');
    expect(opts.headers).toEqual({ Authorization: 'Bearer tok' });
  });

  it('surfaces native upload failures with the backend message', async () => {
    (Platform as any).OS = 'android';
    mockedUploadAsync.mockResolvedValueOnce({
      status: 400,
      body: JSON.stringify({ message: 'Could not read enough text from this file.' }),
    });
    await expect(
      StudyDocsService.ingest({ uri: 'file:///cache/scan.pdf', name: 'scan.pdf', file: null }),
    ).rejects.toThrow(/Could not read enough text/);
  });

  it('deletes a document', async () => {
    mockFetch.mockResolvedValueOnce(okJson({ deleted: true }));
    await StudyDocsService.remove('doc-1');
    expect(mockFetch).toHaveBeenCalledWith(`${BACKEND_URL}/study-docs/doc-1`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer tok' },
    });
  });
});
