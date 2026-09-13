import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Convert Uint8Array to base64 without btoa (which may not exist in RN). */
function uint8ToBase64(bytes: Uint8Array): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let result = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    result += chars[(b0 >> 2) & 0x3f];
    result += chars[((b0 & 3) << 4) | ((b1 >> 4) & 0xf)];
    result += i + 1 < bytes.length ? chars[((b1 & 0xf) << 2) | ((b2 >> 6) & 0x3)] : '=';
    result += i + 2 < bytes.length ? chars[b2 & 0x3f] : '=';
  }
  return result;
}

/**
 * Generate a proper multi-page PDF with correct typography, page breaks,
 * justified text, and professional formatting.
 */
function generatePdf(title: string, text: string): Uint8Array {
  const paragraphs = text
    .split(/\n\n+/)
    .filter((p) => p.trim().length > 0)
    .map((p) => p.trim());

  const pdfEscape = (s: string) =>
    s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

  // A4 dimensions in points
  const PAGE_W = 595;
  const PAGE_H = 842;
  const MARGIN_TOP = 72;    // 1 inch
  const MARGIN_BOTTOM = 72;
  const MARGIN_LEFT = 85;   // ~3cm left for binding
  const MARGIN_RIGHT = 72;  // ~2.5cm right
  const CONTENT_W = PAGE_W - MARGIN_LEFT - MARGIN_RIGHT;

  // Typography
  const TITLE_SIZE = 16;
  const BODY_SIZE = 12;
  const LINE_HEIGHT = 18;   // 1.5x line spacing
  const PARAGRAPH_GAP = 14; // space between paragraphs
  const TITLE_BOTTOM_MARGIN = 36;

  // Average character widths for Times-Roman at 12pt (approximate)
  const CHAR_WIDTHS: Record<string, number> = {
    ' ': 3.2, 'i': 3.3, 'l': 3.3, 'j': 3.3, 't': 4.2, 'f': 4.5,
    'r': 5.0, 's': 5.2, 'k': 6.0, 'z': 5.2, 'c': 5.8, 'e': 5.8,
    'o': 6.2, 'a': 6.2, 'n': 6.2, 'h': 6.5, 'd': 6.5, 'u': 6.5,
    'x': 5.5, 'p': 6.2, 'q': 6.2, 'g': 6.2, 'b': 6.5, 'y': 5.5,
    'm': 9.0, 'w': 8.5, 'v': 6.0, 'I': 4.0, 'J': 4.5, 'L': 5.8,
    'T': 6.5, 'Z': 6.5, 'C': 7.5, 'G': 8.0, 'O': 8.5, 'Q': 8.5,
    'D': 8.0, 'H': 8.0, 'U': 7.5, 'B': 7.5, 'K': 7.5, 'R': 7.8,
    'P': 7.0, 'A': 7.8, 'E': 7.0, 'F': 6.5, 'M': 9.5, 'N': 8.0,
    'S': 7.0, 'V': 7.0, 'W': 10.0, 'X': 7.0, 'Y': 7.0,
  };
  const DEFAULT_CHAR_WIDTH = 6.0;

  function measureText(text: string, fontSize: number): number {
    const scale = fontSize / 12;
    let width = 0;
    for (const ch of text) {
      width += (CHAR_WIDTHS[ch] ?? DEFAULT_CHAR_WIDTH) * scale;
    }
    return width;
  }

  // Word-wrap a paragraph into lines
  function wrapParagraph(text: string, fontSize: number): string[] {
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let currentLine = '';

    for (const word of words) {
      const testLine = currentLine ? `${currentLine} ${word}` : word;
      if (measureText(testLine, fontSize) > CONTENT_W && currentLine) {
        lines.push(currentLine);
        currentLine = word;
      } else {
        currentLine = testLine;
      }
    }
    if (currentLine) lines.push(currentLine);
    return lines;
  }

  // Build all lines with page tracking
  type LineEntry = { text: string; y: number; page: number; fontSize: number };
  const allLines: LineEntry[] = [];
  let currentPage = 0;
  let y = PAGE_H - MARGIN_TOP;
  const maxY = MARGIN_BOTTOM;

  // Title lines (centered)
  const titleLines = wrapParagraph(title, TITLE_SIZE);
  for (const line of titleLines) {
    allLines.push({ text: line, y, page: currentPage, fontSize: TITLE_SIZE });
    y -= TITLE_SIZE + 8;
  }
  y -= TITLE_BOTTOM_MARGIN - (TITLE_SIZE + 8);

  // Body paragraphs
  for (let pi = 0; pi < paragraphs.length; pi++) {
    const paraLines = wrapParagraph(paragraphs[pi], BODY_SIZE);

    for (let li = 0; li < paraLines.length; li++) {
      if (y < maxY) {
        currentPage++;
        y = PAGE_H - MARGIN_TOP;
      }
      allLines.push({ text: paraLines[li], y, page: currentPage, fontSize: BODY_SIZE });
      y -= LINE_HEIGHT;
    }

    // Gap between paragraphs
    y -= PARAGRAPH_GAP - LINE_HEIGHT; // we already subtracted LINE_HEIGHT
    if (pi < paragraphs.length - 1 && y < maxY) {
      currentPage++;
      y = PAGE_H - MARGIN_TOP;
    }
  }

  const totalPages = currentPage + 1;

  // Generate PDF stream content per page
  function buildPageStream(pageNum: number): string {
    const pageLines = allLines.filter((l) => l.page === pageNum);
    const ops: string[] = [];

    for (const line of pageLines) {
      const x = line.fontSize === TITLE_SIZE
        ? MARGIN_LEFT + (CONTENT_W - measureText(line.text, line.fontSize)) / 2
        : MARGIN_LEFT;

      ops.push('BT');
      ops.push(`/F1 ${line.fontSize} Tf`);
      ops.push(`1 0 0 1 ${x.toFixed(2)} ${line.y.toFixed(2)} Tm`);
      ops.push(`(${pdfEscape(line.text)}) Tj`);
      ops.push('ET');
    }

    return ops.join('\n');
  }

  // Build page content streams (each as a separate object)
  const pageStreams: string[] = [];
  for (let p = 0; p < totalPages; p++) {
    pageStreams.push(buildPageStream(p));
  }

  // Assemble PDF objects
  const objects: string[] = [];
  let objNum = 1;

  function addObject(content: string): number {
    const num = objNum++;
    objects.push(`${num} 0 obj\n${content}\nendobj`);
    return num;
  }

  // 1: Catalog
  addObject('<< /Type /Catalog /Pages 2 0 R >>');

  // 2: Pages — list all page object refs
  const pageObjRefs = [];
  for (let p = 0; p < totalPages; p++) {
    pageObjRefs.push(`${3 + p} 0 R`);
  }
  addObject(`<< /Type /Pages /Kids [${pageObjRefs.join(' ')}] /Count ${totalPages} >>`);

  // Content stream objects (after all page objects)
  const contentObjStart = 3 + totalPages;

  // Page objects
  for (let p = 0; p < totalPages; p++) {
    const contentObjNum = contentObjStart + p;
    addObject(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Contents ${contentObjNum} 0 R /Resources << /Font << /F1 ${3 + totalPages + totalPages} 0 R >> >> >>`,
    );
  }

  // Content stream objects
  for (let p = 0; p < totalPages; p++) {
    const stream = pageStreams[p];
    addObject(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  }

  // Font object
  addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>');

  // Build the PDF
  const header = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
  let body = '';
  const bodyOffsets: number[] = [];

  for (const obj of objects) {
    bodyOffsets.push(header.length + body.length);
    body += obj + '\n';
  }

  const xrefOffset = header.length + body.length;
  const totalObjects = objects.length + 1;

  let xref = `xref\n0 ${totalObjects}\n`;
  xref += '0000000000 65535 f \n';
  for (const off of bodyOffsets) {
    xref += String(off).padStart(10, '0') + ' 00000 n \n';
  }

  const trailer = `trailer\n<< /Size ${totalObjects} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  const fullPdf = header + body + xref + trailer;
  return new TextEncoder().encode(fullPdf);
}

function essayToDocHtml(title: string, text: string): string {
  const paragraphs = text
    .split(/\n\n+/)
    .filter((p) => p.trim().length > 0)
    .map((p) => `<p style="text-indent:1.5em;margin-bottom:14pt;line-height:1.8;text-align:justify;">${escapeHtml(p.trim())}</p>`)
    .join('\n');

  return `
<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8">
  <title>${escapeHtml(title)}</title>
  <style>
    body {
      font-family: 'Times New Roman', Times, serif;
      font-size: 12pt;
      line-height: 1.8;
      margin: 2.5cm;
      color: #000;
    }
    h1 {
      font-size: 16pt;
      text-align: center;
      margin-bottom: 28pt;
      font-weight: bold;
    }
    p {
      text-align: justify;
      text-indent: 1.5em;
      margin-bottom: 14pt;
      line-height: 1.8;
    }
  </style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  ${paragraphs}
</body>
</html>`;
}

/**
 * Extract the title from essay text. The model outputs the title as the
 * first line(s) before a blank line. Falls back to the passed-in title.
 */
function extractEssayTitle(text: string, fallback: string): string {
  const lines = text.split('\n');
  const titleLines: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) break; // stop at first blank line
    titleLines.push(trimmed);
  }

  const extracted = titleLines.join(' ').trim();
  // Use extracted title if it looks like a real title (not too long, not a sentence fragment)
  if (extracted.length > 3 && extracted.length < 120) {
    return extracted;
  }
  return fallback;
}

/** Strip the title from essay body text so we don't duplicate it. */
function stripEssayTitle(text: string): string {
  const lines = text.split('\n');
  let bodyStart = 0;

  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].trim()) {
      bodyStart = i + 1;
      break;
    }
  }

  return lines.slice(bodyStart).join('\n').trim();
}

export async function exportEssayPdf(
  title: string,
  text: string,
  _pages: number,
): Promise<string | null> {
  try {
    const essayTitle = extractEssayTitle(text, title);
    const bodyText = stripEssayTitle(text);
    const pdfBytes = generatePdf(essayTitle, bodyText);
    const base64 = uint8ToBase64(pdfBytes);

    const safeName = title.replace(/[^a-zA-Z0-9]/g, '_').substring(0, 50);
    const destUri = `${FileSystem.cacheDirectory}${safeName}.pdf`;

    await FileSystem.writeAsStringAsync(destUri, base64, {
      encoding: FileSystem.EncodingType.Base64,
    });

    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(destUri, {
        mimeType: 'application/pdf',
        dialogTitle: 'Save Essay as PDF',
        UTI: 'com.adobe.pdf',
      });
    }

    return destUri;
  } catch (error) {
    console.error('[EssayExport] PDF export failed:', error);
    throw error;
  }
}

export async function exportEssayDocx(
  title: string,
  text: string,
  _pages: number,
): Promise<string | null> {
  try {
    const essayTitle = extractEssayTitle(text, title);
    const bodyText = stripEssayTitle(text);
    const html = essayToDocHtml(essayTitle, bodyText);

    const safeName = title.replace(/[^a-zA-Z0-9]/g, '_').substring(0, 50);
    const destUri = `${FileSystem.cacheDirectory}${safeName}.doc`;

    await FileSystem.writeAsStringAsync(destUri, html, {
      encoding: FileSystem.EncodingType.UTF8,
    });

    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(destUri, {
        mimeType: 'application/msword',
        dialogTitle: 'Save Essay as DOC',
        UTI: 'com.microsoft.word.doc',
      });
    }

    return destUri;
  } catch (error) {
    console.error('[EssayExport] DOCX export failed:', error);
    throw error;
  }
}
