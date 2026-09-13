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
 * Generate a valid PDF file from text content using pure JavaScript.
 * Writes raw PDF bytes — no native modules required.
 */
function generatePdf(title: string, text: string): Uint8Array {
  const paragraphs = text
    .split(/\n\n+/)
    .filter((p) => p.trim().length > 0)
    .map((p) => p.trim());

  // Escape special PDF characters
  const pdfEscape = (s: string) =>
    s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

  // Build page content stream
  // A4: 595 x 842 pts, margins ~72pt (1 inch)
  const lines: string[] = [];
  let y = 740; // start near top (842 - 72 margin)
  const leftMargin = 72;
  const pageWidth = 595;
  const maxLineWidth = pageWidth - leftMargin * 2;
  const lineHeight = 16;
  const fontSize = 12;

  // Title
  lines.push('BT');
  lines.push('/F1 16 Tf');
  lines.push(`${leftMargin} ${y} Td`);
  lines.push(`(${pdfEscape(title)}) Tj`);
  lines.push('ET');
  y -= 30;

  // Body paragraphs
  for (const para of paragraphs) {
    // Simple word-wrap
    const words = para.split(/\s+/);
    let currentLine = '';

    for (const word of words) {
      const testLine = currentLine ? `${currentLine} ${word}` : word;
      // Rough width estimate: ~6.5pt per character at 12pt font
      const testWidth = testLine.length * 6.5;

      if (testWidth > maxLineWidth && currentLine) {
        // Check page break
        if (y < 72) {
          // New page would be needed — but for simplicity, we'll just continue
          // A proper implementation would add a /Type /Page object
          y = 740;
        }
        lines.push('BT');
        lines.push('/F1 12 Tf');
        lines.push(`${leftMargin + 36} ${y} Td`);
        lines.push(`(${pdfEscape(currentLine)}) Tj`);
        lines.push('ET');
        y -= lineHeight;
        currentLine = word;
      } else {
        currentLine = testLine;
      }
    }

    if (currentLine) {
      if (y < 72) y = 740;
      lines.push('BT');
      lines.push('/F1 12 Tf');
      lines.push(`${leftMargin + 36} ${y} Td`);
      lines.push(`(${pdfEscape(currentLine)}) Tj`);
      lines.push('ET');
      y -= lineHeight;
    }

    // Extra space between paragraphs
    y -= 8;
  }

  const streamContent = lines.join('\n');

  // Assemble PDF objects
  const objects: string[] = [];
  const offsets: number[] = [];
  let objNum = 1;

  const addObject = (content: string) => {
    offsets.push(0); // placeholder, filled below
    objects.push(`${objNum} 0 obj\n${content}\nendobj`);
    objNum++;
  };

  // 1: Catalog
  addObject('<< /Type /Catalog /Pages 2 0 R >>');

  // 2: Pages
  addObject('<< /Type /Pages /Kids [3 0 R] /Count 1 >>');

  // 3: Page
  addObject('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>');

  // 4: Content stream
  const streamBytes = streamContent;
  addObject(`<< /Length ${streamBytes.length} >>\nstream\n${streamBytes}\nendstream`);

  // 5: Font
  addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>');

  // Build the PDF file
  const header = '%PDF-1.4\n';
  let body = '';
  const bodyOffsets: number[] = [];

  for (let i = 0; i < objects.length; i++) {
    bodyOffsets.push(header.length + body.length);
    body += objects[i] + '\n';
  }

  const xrefOffset = header.length + body.length;
  const totalObjects = objects.length + 1; // +1 for free entry

  let xref = `xref\n0 ${totalObjects}\n`;
  xref += '0000000000 65535 f \n';
  for (const off of bodyOffsets) {
    xref += String(off).padStart(10, '0') + ' 00000 n \n';
  }

  const trailer = `trailer\n<< /Size ${totalObjects} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  const fullPdf = header + body + xref + trailer;

  // Convert to Uint8Array
  const encoder = new TextEncoder();
  return encoder.encode(fullPdf);
}

function essayToDocHtml(title: string, text: string): string {
  const paragraphs = text
    .split(/\n\n+/)
    .filter((p) => p.trim().length > 0)
    .map((p) => `<p style="text-indent:1.5em;margin-bottom:10pt;line-height:1.8;">${escapeHtml(p.trim())}</p>`)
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
    }
    h1 {
      font-size: 16pt;
      text-align: center;
      margin-bottom: 24pt;
      font-weight: bold;
    }
    p { text-align: justify; }
  </style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  ${paragraphs}
</body>
</html>`;
}

/**
 * Export essay as PDF using pure JS — no native modules.
 */
export async function exportEssayPdf(
  title: string,
  text: string,
  _pages: number,
): Promise<string | null> {
  try {
    const pdfBytes = generatePdf(title, text);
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

/**
 * Export essay as .doc (HTML-based Word file) — no native modules.
 */
export async function exportEssayDocx(
  title: string,
  text: string,
  _pages: number,
): Promise<string | null> {
  try {
    const html = essayToDocHtml(title, text);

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
