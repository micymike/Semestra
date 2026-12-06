import { ReaderFrame } from './reader-frame.web';
import type { PdfPreviewProps } from './pdf-preview';

/** Self-hosted PDF.js with page navigation, search and selectable text. */
export function PdfPreview(props: PdfPreviewProps) { return <ReaderFrame {...props} kind="pdf" />; }
