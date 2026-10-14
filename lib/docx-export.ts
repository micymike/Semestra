/**
 * docx-export.ts — render a Markdown study document (essay / report) to a
 * real editable .docx (OOXML) with the `docx` library, then hand it to the
 * platform delivery pipeline (share sheet on native, download on web).
 *
 * Supports: #/##/### headings, bullets, numbered lists, pipe tables,
 * **bold** / *italic* runs, quotes, and plain paragraphs. Code fences and
 * images degrade to plain text — documents stay readable and editable.
 */

const GREEN = '10B981';
const DARK = '111111';
const MUTED = '6B7280';

declare const require: any;

function base64ToUint8(base64: string): Uint8Array {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const lookup = new Map<string, number>();
  for (let i = 0; i < chars.length; i++) lookup.set(chars[i], i);
  const clean = base64.replace(/[^A-Za-z0-9+/=]/g, '');
  const pad = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const out = new Uint8Array((clean.length * 3) / 4 - pad);
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = lookup.get(clean[i]) ?? 0;
    const b = lookup.get(clean[i + 1]) ?? 0;
    const c = lookup.get(clean[i + 2]) ?? 0;
    const d = lookup.get(clean[i + 3]) ?? 0;
    out[o++] = (a << 2) | (b >> 4);
    if (o < out.length) out[o++] = ((b & 15) << 4) | (c >> 2);
    if (o < out.length) out[o++] = ((c & 3) << 6) | d;
  }
  return out;
}

interface MdRun {
  text: string;
  bold?: boolean;
  italics?: boolean;
}

/** Split **bold** and *italic* markers into runs. */
function inlineRuns(line: string): MdRun[] {
  const runs: MdRun[] = [];
  const re = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    if (m.index > last) runs.push({ text: line.slice(last, m.index) });
    const tok = m[0];
    if (tok.startsWith('**')) runs.push({ text: tok.slice(2, -2), bold: true });
    else if (tok.startsWith('`')) runs.push({ text: tok.slice(1, -1) });
    else runs.push({ text: tok.slice(1, -1), italics: true });
    last = m.index + tok.length;
  }
  if (last < line.length) runs.push({ text: line.slice(last) });
  return runs.filter((r) => r.text.length > 0);
}

function isTableRow(line: string): boolean {
  return line.trim().startsWith('|') && line.trim().endsWith('|');
}

function isTableSeparator(line: string): boolean {
  const t = line.trim();
  if (!isTableRow(t)) return false;
  return t
    .slice(1, -1)
    .split('|')
    .map((c) => c.trim())
    .filter(Boolean)
    .every((c) => /^:?-+:?$/.test(c));
}

function splitRow(line: string): string[] {
  return line
    .trim()
    .slice(1, -1)
    .split('|')
    .map((c) => c.trim());
}

export async function buildDocxBytes(title: string, markdownBody: string): Promise<Uint8Array> {
  // require() inside the function keeps the heavy library out of app startup
  // (evaluated only when the user taps Export) and works under jest CJS,
  // where dynamic import() is unavailable.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const {
    Document,
    Packer,
    Paragraph,
    TextRun,
    HeadingLevel,
    AlignmentType,
    Table,
    TableRow,
    TableCell,
    WidthType,
  } = require('docx');

  const children: any[] = [];
  const lines = markdownBody.split('\n');

  const pushRuns = (text: string, opts: any = {}) => {
    const runs = inlineRuns(text).map(
      (r) =>
        new TextRun({
          text: r.text,
          bold: r.bold,
          italics: r.italics,
          size: 22,
          color: DARK,
          font: 'Calibri',
        }),
    );
    children.push(new Paragraph({ children: runs, spacing: { after: 160 }, ...opts }));
  };

  let i = 0;
  let inCode = false;
  while (i < lines.length) {
    const line = lines[i];
    const t = line.trim();

    if (t.startsWith('```')) {
      inCode = !inCode;
      i++;
      continue;
    }
    if (inCode) {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: line, size: 20, color: MUTED, font: 'Consolas' })],
          spacing: { after: 60 },
        }),
      );
      i++;
      continue;
    }
    if (!t) {
      i++;
      continue;
    }
    if (t.startsWith('# ')) {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: t.slice(2).trim(), bold: true, size: 40, color: DARK, font: 'Calibri' })],
          heading: HeadingLevel.TITLE,
          spacing: { after: 240 },
        }),
      );
      i++;
      continue;
    }
    if (t.startsWith('## ')) {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: t.slice(3).trim(), bold: true, size: 30, color: GREEN, font: 'Calibri' })],
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 240, after: 160 },
        }),
      );
      i++;
      continue;
    }
    if (t.startsWith('### ')) {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: t.slice(4).trim(), bold: true, size: 25, color: DARK, font: 'Calibri' })],
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 200, after: 120 },
        }),
      );
      i++;
      continue;
    }
    if (/^---+$/.test(t) || /^\*\*\*+$/.test(t)) {
      i++;
      continue;
    }
    const bullet = t.match(/^([-*•])\s+(.+)/);
    if (bullet) {
      const runs = inlineRuns(bullet[2]).map(
        (r) => new TextRun({ text: r.text, bold: r.bold, italics: r.italics, size: 22, color: DARK, font: 'Calibri' }),
      );
      children.push(new Paragraph({ children: runs, bullet: { level: 0 }, spacing: { after: 100 } }));
      i++;
      continue;
    }
    const ordered = t.match(/^(\d+)[.)]\s+(.+)/);
    if (ordered) {
      const runs = inlineRuns(ordered[2]).map(
        (r) => new TextRun({ text: r.text, bold: r.bold, italics: r.italics, size: 22, color: DARK, font: 'Calibri' }),
      );
      children.push(
        new Paragraph({
          children: [new TextRun({ text: `${ordered[1]}. `, bold: true, size: 22, color: DARK, font: 'Calibri' }), ...runs],
          spacing: { after: 100 },
        }),
      );
      i++;
      continue;
    }
    if (isTableRow(t)) {
      const rows: string[][] = [];
      while (i < lines.length && isTableRow(lines[i].trim())) {
        const rowLine = lines[i].trim();
        if (!isTableSeparator(rowLine)) rows.push(splitRow(rowLine));
        i++;
      }
      if (rows.length > 0) {
        const numCols = Math.max(...rows.map((r) => r.length));
        const table = new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: rows.map(
            (row, rIdx) =>
              new TableRow({
                children: Array.from({ length: numCols }, (_, c) => {
                  const cellText = row[c] ?? '';
                  const cellRuns = inlineRuns(cellText).map(
                    (r) =>
                      new TextRun({
                        text: r.text,
                        bold: r.bold || rIdx === 0,
                        italics: r.italics,
                        size: 20,
                        color: DARK,
                        font: 'Calibri',
                      }),
                  );
                  return new TableCell({ children: [new Paragraph({ children: cellRuns })] });
                }),
              }),
          ),
        });
        children.push(table);
      }
      continue;
    }
    if (t.startsWith('> ')) {
      pushRuns(t.slice(2).trim(), { indent: { left: 720 } });
      i++;
      continue;
    }
    pushRuns(t.replace(/^!\[([^\]]*)\]\([^)]+\)$/, '$1').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'));
    i++;
  }

  const doc = new Document({
    title,
    creator: 'Semestra AI Tutor',
    sections: [
      {
        children: [
          new Paragraph({
            children: [new TextRun({ text: title, bold: true, size: 44, color: DARK, font: 'Calibri' })],
            heading: HeadingLevel.TITLE,
            alignment: AlignmentType.LEFT,
            spacing: { after: 320 },
          }),
          ...children,
        ],
      },
    ],
  });

  const base64 = await Packer.toBase64String(doc);
  if (!base64) throw new Error('Empty document output');
  return base64ToUint8(base64);
}
