import type { Deliverable } from './file-delivery.types';

/**
 * Web delivery: share the generated file through the Web Share API when the
 * browser supports files, otherwise download it. There is no filesystem to
 * write to, so the returned "path" is just the download file name.
 */
export async function deliverFile(deliverable: Deliverable): Promise<string> {
  const blob =
    deliverable.kind === 'bytes'
      ? new Blob([deliverable.bytes as unknown as BlobPart], { type: deliverable.mimeType })
      : new Blob([deliverable.text], { type: deliverable.mimeType });

  if (typeof File !== 'undefined' && typeof navigator !== 'undefined' && navigator.canShare) {
    const shared = new File([blob], deliverable.fileName, { type: deliverable.mimeType });
    if (navigator.canShare({ files: [shared] })) {
      await navigator.share({ files: [shared], title: deliverable.fileName });
      return deliverable.fileName;
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = deliverable.fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);

  return deliverable.fileName;
}
