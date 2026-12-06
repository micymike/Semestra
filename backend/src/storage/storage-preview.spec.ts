import { EventEmitter } from 'events';
import { Readable, Writable } from 'stream';
import { StorageController } from './storage.controller';

describe('authorized document streaming', () => {
  const supabase = { getCurrentUser: jest.fn(), getReadableFileRecord: jest.fn() };
  const r2 = { extractKeyFromUrl: jest.fn(), getPreviewStream: jest.fn(), generatePresignedDownloadUrl: jest.fn() };
  const controller = new StorageController(r2 as any, supabase as any, {} as any, {} as any);
  let request: any;
  let response: any;
  let chunks: Buffer[];
  beforeEach(() => {
    jest.clearAllMocks(); chunks = [];
    request = Object.assign(new EventEmitter(), { headers: { authorization: 'Bearer token' } });
    response = Object.assign(new Writable({ write(chunk, _encoding, done) { chunks.push(chunk); done(); } }), {
      status: jest.fn().mockReturnThis(), setHeader: jest.fn(), headersSent: false,
    });
    supabase.getCurrentUser.mockResolvedValue({ id: 'student' });
    supabase.getReadableFileRecord.mockResolvedValue({ unit_id: 'unit', public_id: 'unit/notes.pdf' });
    r2.getPreviewStream.mockResolvedValue({ Body: Readable.from([Buffer.from('PDF bytes')]), ContentType: 'application/pdf', ContentLength: 9 });
    r2.generatePresignedDownloadUrl.mockResolvedValue('https://storage.example/signed.pdf');
  });
  it('streams bytes without buffering the object and sets private/no-store headers', async () => {
    await controller.previewFile(request, 'file', response);
    expect(Buffer.concat(chunks).toString()).toBe('PDF bytes');
    expect(supabase.getReadableFileRecord).toHaveBeenCalledWith('file', 'Bearer token');
    expect(r2.getPreviewStream).toHaveBeenCalledWith('unit/notes.pdf', undefined, expect.any(AbortSignal));
    expect(response.status).toHaveBeenCalledWith(200);
    expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
    expect(response.setHeader).toHaveBeenCalledWith('X-Content-Type-Options', 'nosniff');
  });
  it('forwards single-byte ranges and returns partial-content headers', async () => {
    request.headers.range = 'bytes=0-8';
    r2.getPreviewStream.mockResolvedValue({ Body: Readable.from(['PDF bytes']), ContentRange: 'bytes 0-8/100', ContentLength: 9 });
    await controller.previewFile(request, 'file', response);
    expect(response.status).toHaveBeenCalledWith(206);
    expect(response.setHeader).toHaveBeenCalledWith('Content-Range', 'bytes 0-8/100');
    expect(r2.getPreviewStream.mock.calls[0][1]).toBe('bytes=0-8');
  });
  it('streams a course-linked community file visible under RLS without requiring a unit', async () => {
    supabase.getReadableFileRecord.mockResolvedValue({ unit_id: null, course_id: 'course', ownership_scope: 'community', public_id: 'community/notes.pdf' });
    await controller.previewFile(request, 'community-note', response);
    expect(r2.getPreviewStream).toHaveBeenCalledWith('community/notes.pdf', undefined, expect.any(AbortSignal));
  });
  it('denies unauthenticated users before querying the file', async () => {
    supabase.getCurrentUser.mockResolvedValue(null);
    await expect(controller.previewFile(request, 'file', response)).rejects.toMatchObject({ status: 401 });
    expect(supabase.getReadableFileRecord).not.toHaveBeenCalled();
    expect(r2.getPreviewStream).not.toHaveBeenCalled();
  });
  it('denies files hidden by RLS before reading storage', async () => {
    supabase.getReadableFileRecord.mockResolvedValue(null);
    await expect(controller.previewFile(request, 'file', response)).rejects.toMatchObject({ status: 401 });
    expect(r2.getPreviewStream).not.toHaveBeenCalled();
  });
  it('rejects multipart ranges before accessing storage', async () => {
    request.headers.range = 'bytes=0-4,6-8';
    await expect(controller.previewFile(request, 'file', response)).rejects.toMatchObject({ status: 416 });
    expect(r2.getPreviewStream).not.toHaveBeenCalled();
  });
  it('maps unavailable storage ranges to 416 without leaking provider details', async () => {
    r2.getPreviewStream.mockRejectedValue({ $metadata: { httpStatusCode: 416 } });
    await expect(controller.previewFile(request, 'file', response)).rejects.toMatchObject({ status: 416 });
  });
  it('refreshes a community signed URL using the same caller-scoped file visibility', async () => {
    supabase.getReadableFileRecord.mockResolvedValue({ unit_id: null, course_id: 'course', ownership_scope: 'community', public_id: 'community/notes.pdf', title: 'Lecture', file_type: 'PDF' });
    await expect(controller.getDownloadUrl(request, 'community-note')).resolves.toMatchObject({ downloadUrl: 'https://storage.example/signed.pdf', contentType: 'application/pdf' });
    expect(supabase.getReadableFileRecord).toHaveBeenCalledWith('community-note', 'Bearer token');
    expect(r2.generatePresignedDownloadUrl).toHaveBeenCalledWith('community/notes.pdf', 3600, 'PDF');
  });
  it('does not sign a URL for a file hidden by RLS', async () => {
    supabase.getReadableFileRecord.mockResolvedValue(null);
    await expect(controller.getDownloadUrl(request, 'private-note')).rejects.toMatchObject({ status: 401 });
    expect(r2.generatePresignedDownloadUrl).not.toHaveBeenCalled();
  });
});
