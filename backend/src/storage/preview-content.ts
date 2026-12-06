export function previewContentType(type?: string, name?: string): string {
  const mime = (type ?? '').split(';')[0].trim().toLowerCase();
  if (mime.includes('/') && mime !== 'application/octet-stream') return mime;
  const extension = (name ?? '').split('?')[0].match(/[.]([a-z0-9]+)$/i)?.[1]?.toLowerCase();
  const types: Record<string, string> = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', doc: 'application/msword', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', txt: 'text/plain', md: 'text/markdown' };
  return types[extension ?? ''] ?? (mime === 'pdf' ? 'application/pdf' : mime === 'text' ? 'text/plain' : 'application/octet-stream');
}

export function isValidPreviewRange(range?: string): boolean {
  if (!range) return true;
  const match = /^bytes=([0-9]*)-([0-9]*)$/.exec(range);
  if (!match || (!match[1] && !match[2])) return false;
  if (!match[1]) return Number.isSafeInteger(Number(match[2])) && Number(match[2]) > 0;
  const start = Number(match[1]); const end = match[2] ? Number(match[2]) : undefined;
  return Number.isSafeInteger(start) && start >= 0 && (end === undefined || (Number.isSafeInteger(end) && end >= start));
}
