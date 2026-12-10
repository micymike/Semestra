/**
 * Shared display-math extraction for the tutor markdown pipeline.
 * Used by BOTH renderers: math-markdown.web.tsx (KaTeX) and
 * math-markdown.tsx (native KaTeX WebView blocks). Single source of truth —
 * do not fork the scanning rules per platform.
 */


export const MATH_BLOCK_PREFIX = '[MATH_BLOCK:';

export interface Extracted {
  text: string;
  blocks: string[];
}

/**
 * Pull display delimiters and LaTeX environments out of the text and
 * replace them with placeholder lines. Placeholders form their own
 * paragraphs, so display math renders centered instead of inheriting
 * a list bullet or running into surrounding prose.
 */
export function extractDisplayMath(text: string): Extracted {
  const blocks: string[] = [];
  let out = '';
  let i = 0;
  const n = text.length;

  while (i < n) {
    // Skip fenced code blocks — $$ / \[ inside ``` is literal example code,
    // not math to typeset.
    if (text.startsWith('```', i)) {
      const end = text.indexOf('```', i + 3);
      const close = end !== -1 ? end + 3 : n;
      out += text.slice(i, close);
      i = close;
      continue;
    }
    // Inline math is typeset in place by renderInline. Copy the whole span
    // through untouched: lifting a matrix environment out of `$...$` would
    // leave its dollar delimiters behind as literal text mid-sentence.
    if (text[i] === '$' && text[i + 1] !== '$') {
      const end = findInlineMathEnd(text, i + 1);
      if (end !== -1) {
        // Consume the whole span atomically regardless of the looksLikeMath
        // verdict. A rejected (currency/prose) span passes through as plain
        // text unchanged, but skipping it char-by-char would re-read the
        // closing `$` as an opener pairing with a later `$` — the phantom
        // span that merges prose into math.
        out += text.slice(i, end + 1);
        i = end + 1;
        continue;
      }
    }
    if (text.startsWith('\\begin{', i)) {
      const nameEnd = text.indexOf('}', i + 7);
      if (nameEnd !== -1) {
        const environment = text.slice(i + 7, nameEnd);
        const endTag = `\\end{${environment}}`;
        const end = text.indexOf(endTag, nameEnd + 1);
        if (end !== -1) {
          out += `\n\n${MATH_BLOCK_PREFIX}${blocks.length}]\n\n`;
          blocks.push(text.slice(i, end + endTag.length));
          i = end + endTag.length;
          continue;
        }
      }
    }
    if (text.startsWith('\\[', i)) {
      const end = text.indexOf('\\]', i + 2);
      if (end !== -1) {
        const tex = text.slice(i + 2, end).trim();
        if (tex) {
          out += `\n\n${MATH_BLOCK_PREFIX}${blocks.length}]\n\n`;
          blocks.push(tex);
          i = end + 2;
          continue;
        }
      }
    }
    if (text.startsWith('$$', i)) {
      const end = text.indexOf('$$', i + 2);
      if (end !== -1) {
        const tex = text.slice(i + 2, end).trim();
        if (tex) {
          out += `\n\n${MATH_BLOCK_PREFIX}${blocks.length}]\n\n`;
          blocks.push(tex);
          i = end + 2;
          continue;
        }
      }
    }
    out += text[i];
    i++;
  }

  return { text: out, blocks };
}

export function findInlineMathEnd(text: string, start: number): number {
  for (let j = start; j < text.length; j++) {
    const c = text[j];
    if (c === '\\') { j++; continue; }
    if (c === '\n') return -1;
    if (c === '$') return j;
  }
  return -1;
}

/**
 * Inline classifier shared with the web renderer (re-exported here so both
 * renderers import the predicate from one module).
 */
export { looksLikeMath as looksLikeMathInline } from './latex-renderer';

/** Split extracted text on placeholders: [{type:'text'|'math', ...}]. */
export type DisplaySegment =
  | { type: 'text'; text: string }
  | { type: 'math'; tex: string; display: true };

export function splitDisplaySegments(extracted: Extracted): DisplaySegment[] {
  const segments: DisplaySegment[] = [];
  const re = new RegExp(`\\${MATH_BLOCK_PREFIX}(\\d+)\\]`, 'g');
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(extracted.text)) !== null) {
    if (m.index > last) segments.push({ type: 'text', text: extracted.text.slice(last, m.index) });
    const idx = parseInt(m[1], 10);
    if (!isNaN(idx) && extracted.blocks[idx] !== undefined) {
      segments.push({ type: 'math', tex: extracted.blocks[idx], display: true });
    }
    last = m.index + m[0].length;
  }
  if (last < extracted.text.length) segments.push({ type: 'text', text: extracted.text.slice(last) });
  return segments.filter((s) => (s.type === 'text' ? s.text.length > 0 : true));
}
