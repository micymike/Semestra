import { ReaderFrame } from './reader-frame.web';
import type { PdfPreviewProps } from './pdf-preview';

export function DocxPreview(props: PdfPreviewProps) { return <ReaderFrame {...props} kind="docx" />; }
