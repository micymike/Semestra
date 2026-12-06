import { isValidPreviewRange, previewContentType } from './preview-content';

describe('document preview metadata', () => {
  it.each([
    ['PDF', 'opaque', 'application/pdf'],
    ['DOCUMENT', 'unit/notes.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
    ['DOCUMENT', 'notes.doc', 'application/msword'],
    ['application/octet-stream', 'notes.PDF', 'application/pdf'],
    ['IMAGE', 'diagram.jpg', 'image/jpeg'],
    ['TEXT', 'opaque', 'text/plain'],
    ['DOCUMENT', 'opaque', 'application/octet-stream'],
    ['application/pdf; charset=binary', 'notes', 'application/pdf'],
  ])('resolves %s / %s without guessing Office formats', (type, name, expected) => {
    expect(previewContentType(type, name)).toBe(expected);
  });
  it.each([undefined, 'bytes=0-0', 'bytes=0-', 'bytes=100-200', 'bytes=-500'])('accepts a single range %s', (range) => {
    expect(isValidPreviewRange(range)).toBe(true);
  });
  it.each(['bytes=-', 'bytes=-0', 'bytes=10-2', 'bytes=0-2,4-6', 'bytes=a-b', 'items=0-4', 'bytes=9007199254740992-', 'bytes=1-9007199254740992'])('rejects invalid range %s', (range) => {
    expect(isValidPreviewRange(range)).toBe(false);
  });
});
