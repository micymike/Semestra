jest.mock('react-native', () => ({ Platform: { OS: 'web' } }));
jest.mock('expo-file-system/legacy', () => ({ uploadAsync: jest.fn() }));
jest.mock('@/lib/api-config', () => ({ BACKEND_URL: 'https://api.example' }));

import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { extractTextFromFile } from '@/lib/extract-text';

const originalFetch = global.fetch;
const fetchMock = jest.fn();
const extractionResponse = {
  status: 200,
  text: async () => JSON.stringify({ success: true, data: { extractedText: 'Lecture notes', wordCount: 2 } }),
};

beforeEach(() => {
  jest.clearAllMocks();
  Platform.OS = 'web';
  global.fetch = fetchMock;
});
afterEach(() => { global.fetch = originalFetch; });

describe('text extraction uploads', () => {
  it('uploads the browser File as a file part with its original filename', async () => {
    const file = new File(['%PDF-1.7 test'], 'lecture.pdf', { type: 'application/pdf' });
    fetchMock.mockResolvedValueOnce(extractionResponse);
    await expect(extractTextFromFile('blob:picked', file.name, file.type, { webFile: file }))
      .resolves.toEqual({ text: 'Lecture notes', wordCount: 2 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, request] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.example/file-extraction/extract-text');
    const uploaded = request.body.get('file');
    expect(uploaded).toBeInstanceOf(Blob);
    expect(uploaded.name).toBe('lecture.pdf');
    expect(await uploaded.text()).toBe('%PDF-1.7 test');
    // The browser must supply the multipart boundary, not a manual header.
    expect(request.headers).toBeUndefined();
    expect(FileSystem.uploadAsync).not.toHaveBeenCalled();
  });

  it.each(['blob:picked', 'data:application/pdf;base64,JVBERg=='])('reads %s as a Blob when the caller has no browser File', async (uri) => {
    fetchMock.mockResolvedValueOnce({ ok: true, blob: async () => new Blob(['%PDF'], { type: 'application/pdf' }) });
    fetchMock.mockResolvedValueOnce(extractionResponse);
    await extractTextFromFile(uri, 'notes.pdf', 'application/pdf');
    expect(fetchMock.mock.calls[0][0]).toBe(uri);
    const uploaded = fetchMock.mock.calls[1][1].body.get('file');
    expect(uploaded).toBeInstanceOf(Blob);
    expect(uploaded.name).toBe('notes.pdf');
    expect(await uploaded.text()).toBe('%PDF');
    expect(FileSystem.uploadAsync).not.toHaveBeenCalled();
  });

  it('does not send an empty upload if the selected URL cannot be read', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false });
    await expect(extractTextFromFile('blob:expired', 'notes.pdf', 'application/pdf')).rejects.toThrow('Please select it again');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('preserves specific backend rejection messages', async () => {
    fetchMock.mockResolvedValueOnce({ status: 400, text: async () => JSON.stringify({ message: 'Password-protected PDF' }) });
    await expect(extractTextFromFile('blob:picked', 'notes.pdf', 'application/pdf', { webFile: new Blob(['pdf']) }))
      .rejects.toThrow('Password-protected PDF');
  });

  it('continues streaming native files through expo-file-system', async () => {
    Platform.OS = 'android';
    (FileSystem.uploadAsync as jest.Mock).mockResolvedValueOnce({ status: 200, body: await extractionResponse.text() });
    await expect(extractTextFromFile('content://notes', 'notes.pdf', 'application/pdf')).resolves.toEqual({ text: 'Lecture notes', wordCount: 2 });
    expect(FileSystem.uploadAsync).toHaveBeenCalledWith('https://api.example/file-extraction/extract-text', 'content://notes', expect.objectContaining({ fieldName: 'file', uploadType: 1 }));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
