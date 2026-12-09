import type { Deliverable } from './file-delivery.types';
export { deliverFile as deliverWrapFile } from './file-delivery.web';

/** A real download, even when the browser also supports native sharing. */
export async function downloadWrapFile(file: Deliverable): Promise<string> {
  const blob = file.kind === 'bytes' ? new Blob([file.bytes as unknown as BlobPart], { type: file.mimeType }) : new Blob([file.text], { type: file.mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url; link.download = file.fileName;
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return file.fileName;
}
