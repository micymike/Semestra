export type DocumentPreviewKind = 'pdf' | 'docx' | 'image' | 'text' | 'unsupported';

/** Prefer server metadata: a note's display title need not include an extension. */
export function getDocumentPreviewKind(
  fileType?: string,
  title?: string,
  url?: string,
): DocumentPreviewKind {
  const mime = (fileType || '').split(';')[0].trim().toLowerCase();
  if (mime === 'application/pdf' || mime === 'pdf') return 'pdf';
  if (mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || mime === 'docx') return 'docx';
  if (mime.startsWith('image/')) return 'image';
  if (mime === 'text/plain' || mime === 'text/markdown') return 'text';

  let path = '';
  try { path = decodeURIComponent(new URL(url || '').pathname); } catch { /* local/missing URL */ }
  const extension = (path.match(/[.]([a-z0-9]+)$/i)?.[1]
    || title?.match(/[.]([a-z0-9]+)$/i)?.[1] || '').toLowerCase();
  if (extension === 'pdf') return 'pdf';
  if (extension === 'docx') return 'docx';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp'].includes(extension)) return 'image';
  if (['txt', 'md'].includes(extension)) return 'text';
  if (!extension && mime === 'image') return 'image';
  if (!extension && mime === 'text') return 'text';
  // DOCUMENT is a legacy category, not proof of DOCX (it also covers .doc).
  if (extension || (mime && mime !== 'application/octet-stream')) return 'unsupported';
  // Older file records sometimes lack both MIME and extension. Allow a PDF
  // attempt; the renderer's error state keeps the browser escape hatch visible.
  return 'pdf';
}
