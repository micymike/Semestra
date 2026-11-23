import { WebView } from '@/components/web-view';
import type { PdfPreviewProps } from './pdf-preview';

/** Use the browser's PDF viewer directly. No Google Viewer size limits,
 * third-party document fetching, or native modules in the web bundle. */
export function PdfPreview({ url, onLoad, onError }: PdfPreviewProps) {
  return (
    <WebView
      source={{ uri: url }}
      style={{ flex: 1 }}
      onLoadEnd={onLoad}
      onError={onError}
    />
  );
}
