import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { DocumentPreview } from '@/components/documents/document-preview';
import { PdfPreview as WebPdfPreview } from '@/components/documents/pdf-preview.web';
import { DocxPreview as WebDocxPreview } from '@/components/documents/docx-preview.web';
import { r2FileUploadService } from '@/lib/r2-file-upload';
import { getDocumentPreviewKind } from '@/lib/document-preview';

jest.mock('@/lib/r2-file-upload', () => ({
  r2FileUploadService: { getDownloadUrl: jest.fn() },
}));
// The note view renders paragraphs through MathMarkdownText, whose
// MarkdownText path reads the theme palette.
jest.mock('@/contexts/theme-context', () => ({
  useTheme: () => ({
    isDark: false,
    palette: {
      bg: '#FFFFFF',
      card: '#FFFFFF',
      text: '#11181C',
      muted: '#4B5563',
      border: '#E5E7EB',
      tintBorder: '#99F6E4',
      primary: '#14B8A6',
      primaryDark: '#0F766E',
    },
  }),
}));
jest.mock('@/components/documents/reader-frame.web', () => ({
  ReaderFrame: (props: any) => {
    const { View } = require('react-native');
    return <View testID="reader-frame" {...props} />;
  },
}));
jest.mock('@/components/documents/pdf-preview', () => ({
  PdfPreview: (props: any) => {
    const { View } = require('react-native');
    return <View testID="pdf-preview" {...props} />;
  },
}));
jest.mock('@/components/web-view', () => ({
  WebView: (props: any) => {
    const { View } = require('react-native');
    return <View testID="web-preview" {...props} />;
  },
}));

// Signed-link refresh involves promises plus UI re-render; on a fully loaded
// parallel worker this can exceed Jest's 5s default test timeout.
jest.setTimeout(15000);

const getDownloadUrl = r2FileUploadService.getDownloadUrl as jest.Mock;
const signedUrl = 'https://storage.example/large%20notes.pdf?X-Amz-Signature=abc&X-Amz-Expires=3600';

describe('document preview', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getDownloadUrl.mockResolvedValue({ downloadUrl: signedUrl, fileType: 'application/pdf' });
  });

  it('refreshes the link on opening and sends the unchanged signed URL to the PDF renderer', async () => {
    render(<DocumentPreview fileId="file-1" url="https://storage.example/expired.pdf" title="Large notes" />);
    expect(screen.getByText('Preparing document…')).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('pdf-preview').props.url).toBe(signedUrl));
    expect(getDownloadUrl).toHaveBeenCalledWith('file-1', expect.any(AbortSignal));
  });

  it('uses the self-hosted reader on web without sending private URLs to Google Viewer', () => {
    render(<WebPdfPreview url={signedUrl} onLoad={jest.fn()} onError={jest.fn()} />);
    expect(screen.getByTestId('reader-frame').props.url).toBe(signedUrl);
    expect(screen.getByTestId('reader-frame').props.kind).toBe('pdf');
  });

  it('uses the Word reader for web DOCX files', () => {
    render(<WebDocxPreview url="https://storage.example/notes.docx" fileId="word-1" onLoad={jest.fn()} onError={jest.fn()} />);
    const props = screen.getByTestId('reader-frame').props;
    expect(props.kind).toBe('docx');
    expect(props.fileId).toBe('word-1');
  });

  it('still uses a legacy link if refreshing is unavailable', async () => {
    getDownloadUrl.mockRejectedValue(new Error('Unavailable'));
    render(<DocumentPreview fileId="legacy" url={signedUrl} />);
    await waitFor(() => expect(screen.getByTestId('pdf-preview').props.url).toBe(signedUrl));
  });

  it('uses normalized MIME metadata for an opaque legacy storage key', async () => {
    getDownloadUrl.mockResolvedValue({ downloadUrl: 'https://storage.example/opaque', fileType: 'DOCUMENT', contentType: 'application/pdf', sourceFileName: 'opaque' });
    render(<DocumentPreview fileId="legacy-pdf" title="Lecture notes" />);
    expect((await screen.findByTestId('pdf-preview')).props.fileId).toBe('legacy-pdf');
  });

  it('preserves extracted line breaks and the final sentence in saved-text recovery', async () => {
    const content = '1. First point\n2. Second point\nFinal sentence without punctuation';
    render(<DocumentPreview fallbackContent={content} />);
    // Paragraphs now render through MathMarkdownText, which parses the
    // numbered lines as a list block — every line must survive.
    expect(await screen.findByText('First point')).toBeTruthy();
    expect(screen.getByText('2.')).toBeTruthy();
    expect(screen.getByText('Second point')).toBeTruthy();
    expect(screen.getByText('Final sentence without punctuation')).toBeTruthy();
  });

  it('shows retry/browser controls after a rendering error and fetches a new URL on retry', async () => {
    render(<DocumentPreview fileId="file-1" />);
    const preview = await screen.findByTestId('pdf-preview');
    fireEvent(preview, 'error');
    expect(screen.getByText(/Could not load this document/)).toBeTruthy();
    expect(screen.getByText('You can still use the AI chat.')).toBeTruthy();
    expect(screen.getByText('Open in browser ↗')).toBeTruthy();
    fireEvent.press(screen.getByText('Retry'));
    await waitFor(() => expect(getDownloadUrl).toHaveBeenCalledTimes(2));
    expect(await screen.findByTestId('pdf-preview')).toBeTruthy();
  });

  it('opens the original signed URL externally', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    render(<DocumentPreview url={signedUrl} />);
    fireEvent.press(await screen.findByText('Open in browser ↗'));
    expect(openURL).toHaveBeenCalledWith(signedUrl);
    openURL.mockRestore();
  });

  it('uses saved note text when there is no original file', async () => {
    render(<DocumentPreview fallbackContent="These are my saved notes." />);
    expect(await screen.findByText('These are my saved notes.')).toBeTruthy();
    expect(screen.queryByTestId('pdf-preview')).toBeNull();
  });

  it('shows saved text and an external link for Word documents on native', async () => {
    getDownloadUrl.mockResolvedValue({ downloadUrl: 'https://storage.example/notes.docx', fileType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    render(<DocumentPreview fileId="docx-1" fallbackContent="Extracted lecture notes" />);
    expect(await screen.findByText('Extracted lecture notes')).toBeTruthy();
    expect(screen.getByText('Open in browser ↗')).toBeTruthy();
    expect(screen.queryByTestId('pdf-preview')).toBeNull();
  });

  it('does not replace the current document with a late URL from the previous file', async () => {
    let resolveFirst!: (value: any) => void;
    getDownloadUrl.mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }));
    const { rerender } = render(<DocumentPreview fileId="first" />);
    rerender(<DocumentPreview fileId="second" />);
    await waitFor(() => expect(screen.getByTestId('pdf-preview').props.url).toBe(signedUrl));
    await act(async () => { resolveFirst({ downloadUrl: 'https://storage.example/wrong.pdf' }); });
    await waitFor(() => expect(screen.getByTestId('pdf-preview').props.url).toBe(signedUrl));
  });

  it('does not remain stuck if refreshing a link hangs', () => {
    jest.useFakeTimers();
    try {
      getDownloadUrl.mockReturnValue(new Promise(() => {}));
      render(<DocumentPreview fileId="offline" url={signedUrl} />);
      act(() => { jest.advanceTimersByTime(15000); });
      expect(screen.getByTestId('pdf-preview').props.url).toBe(signedUrl);
      expect(getDownloadUrl.mock.calls[0][1].aborted).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('document type detection', () => {
  it.each([
    ['application/pdf; charset=binary', 'Lecture 1', '', 'pdf'],
    ['application/octet-stream', 'Lecture', signedUrl, 'pdf'],
    ['', 'Notes.PDF', '', 'pdf'],
    ['image/png', 'Diagram', '', 'image'],
    ['', 'Diagram.JPG', '', 'image'],
    ['text/plain', 'Notes', '', 'text'],
    ['', 'Notes.docx', '', 'docx'],
    ['DOCUMENT', 'Notes', 'https://storage.example/notes.docx?signature=abc', 'docx'],
    ['DOCUMENT', 'Notes', 'https://storage.example/notes.doc', 'unsupported'],
    ['IMAGE', 'Diagram', '', 'image'],
    ['PDF', 'Lecture', '', 'pdf'],
    ['', 'Slides', 'https://storage.example/slides.pptx?signature=abc', 'unsupported'],
    ['', 'Old notes without metadata', '', 'pdf'],
  ])('detects %s / %s', (mime, title, url, expected) => {
    expect(getDocumentPreviewKind(mime, title, url)).toBe(expected);
  });
});
