/**
 * MathMarkdownText — web build.
 *
 * Renders tutor markdown with KaTeX-typeset math:
 *   - display math \[...\] / $$...$$ / LaTeX environments are lifted
 *     into centered blocks BEFORE markdown parsing, so they never get
 *     swallowed into a list item or paragraph
 *   - inline math $...$ / \(...\) is typeset in place
 *   - everything else (headers, lists, tables, code, quotes, links)
 *     maps to HTML matching the native MarkdownText look
 *
 * Currency like "$5 and $10" is left as plain text (looksLikeMath
 * heuristic), so prices don't get math-fonted.
 */

import React from 'react';
import katex from 'katex';
// KaTeX CSS (incl. webfonts) is loaded via CDN <link> in app/+html.tsx —
// importing 'katex/dist/katex.min.css' here makes Metro warn
// "Importing local resources in CSS is not supported yet" and drops the fonts.
import { useTheme } from '@/contexts/theme-context';
import { parseBlocks, type Block } from './markdown-text';
import type { MathMarkdownTextProps } from './math-markdown.types';
import { looksLikeMath, renderLatex } from '@/lib/latex-renderer';
import { mathNormalise } from '@/lib/math-normalize';

// ─── Styles (injected once) ──────────────────────────────────────────
// Theme-aware via CSS variables: the static sheet only defines structure +
// light-mode fallbacks, while each <div> sets --mm-* from the palette so
// dark mode gets bright text and dark surfaces without re-injecting.

let stylesInjected = false;

function ensureStyles(): void {
  if (stylesInjected || typeof document === 'undefined') return;
  if (document.getElementById('semestra-math-markdown')) {
    stylesInjected = true;
    return;
  }
  const style = document.createElement('style');
  style.id = 'semestra-math-markdown';
  style.textContent = `
    .mm-root { word-wrap: break-word; overflow-wrap: break-word; line-height: 1.75; letter-spacing: 0.15px; }
    .mm-root p { margin: 0 0 14px; }
    .mm-root p:last-child { margin-bottom: 0; }
    /* Keep KaTeX's accessible MathML available to assistive tech, but never
       let it render as a second visible copy when the CDN stylesheet is late. */
    .mm-root .katex-mathml {
      position: absolute; clip: rect(1px, 1px, 1px, 1px);
      padding: 0; border: 0; height: 1px; width: 1px; overflow: hidden;
    }
    .mm-root h1, .mm-root h2, .mm-root h3,
    .mm-root h4, .mm-root h5, .mm-root h6 {
      color: var(--mm-heading, #11181C); font-weight: 700; margin: 20px 0 10px; line-height: 1.4;
    }
    .mm-root h1 { font-size: 1.45em; }
    .mm-root h2 { font-size: 1.3em; }
    .mm-root h3 { font-size: 1.18em; }
    .mm-root h4 { font-size: 1.08em; }
    .mm-root h5, .mm-root h6 { font-size: 1em; }
    .mm-root code {
      font-family: 'Courier New', ui-monospace, monospace;
      background: rgba(20,184,166,0.08); color: var(--mm-code-fg, #0F766E);
      padding: 1px 3px; border-radius: 3px; font-size: 0.92em;
    }
    .mm-root pre {
      background: var(--mm-pre-bg, #F9FAFB); border: 1px solid var(--mm-pre-border, #99F6E4);
      border-radius: 8px; padding: 10px; margin: 8px 0; overflow-x: auto;
    }
    .mm-root pre code { background: transparent; padding: 0; color: var(--mm-code-fg, #0F766E); }
    .mm-root a { color: var(--mm-link, #0F766E); text-decoration: underline; }
    .mm-root ul, .mm-root ol { margin: 12px 0 16px; padding-left: 24px; }
    .mm-root li { margin: 8px 0; line-height: 1.7; }
    .mm-root li::marker { color: var(--mm-link, #0F766E); font-weight: 600; }
    .mm-root blockquote {
      border-left: 3px solid rgba(20,184,166,0.4); padding-left: 10px;
      margin: 8px 0; color: var(--mm-quote-fg, #4B5563); font-style: italic;
    }
    .mm-root table {
      border-collapse: collapse; margin: 10px 0;
      border: 1px solid rgba(20,184,166,0.2); border-radius: 8px;
      overflow: hidden; display: block; max-width: 100%;
    }
    .mm-root th {
      background: rgba(20,184,166,0.08); color: var(--mm-heading, #11181C); font-weight: 700;
      padding: 8px 10px; border-right: 1px solid rgba(20,184,166,0.15);
      text-align: left; white-space: nowrap;
    }
    .mm-root td {
      padding: 8px 10px; border-right: 1px solid rgba(20,184,166,0.1);
      border-top: 1px solid rgba(20,184,166,0.1); vertical-align: top;
    }
    .mm-root tr:nth-child(even) td { background: var(--mm-zebra, #F9FAFB); }
    .mm-display { text-align: center; margin: 12px 0; overflow-x: auto; padding: 4px 0; }
    .mm-math-fallback { white-space: pre-wrap; font-family: ui-monospace, monospace; }
  `;
  document.head.appendChild(style);
  stylesInjected = true;
}

// ─── Helpers ─────────────────────────────────────────────────────────

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderMath(tex: string, display: boolean): string {
  try {
    return katex.renderToString(tex, {
      displayMode: display,
      throwOnError: true,
      strict: false,
      trust: false,
      errorColor: '#ef4444',
    });
  } catch {
    // Malformed model output should degrade to readable Unicode/plain math,
    // not KaTeX's red parse-error message or a wall of raw LaTeX commands.
    const readable = renderLatex(tex, { blockDisplayMath: false }).trim();
    return `<span class="mm-math-fallback">${escapeHtml(readable || tex)}</span>`;
  }
}

/** Is the text between two `$` actually math, or currency/prose? */
// ─── Display math extraction ─────────────────────────────────────────

const MATH_BLOCK_PREFIX = '[MATH_BLOCK:';

interface Extracted {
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
      if (end !== -1 && looksLikeMath(text.slice(i + 1, end))) {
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

// ─── Inline rendering ────────────────────────────────────────────────

function findInlineMathEnd(text: string, start: number): number {
  for (let j = start; j < text.length; j++) {
    const c = text[j];
    if (c === '\\') { j++; continue; }
    if (c === '\n') return -1;
    if (c === '$') return j;
  }
  return -1;
}

function renderInline(text: string, displayBlocks: string[]): string {
  let out = '';
  let i = 0;
  const n = text.length;

  while (i < n) {
    const ch = text[i];

    // display-math placeholder
    if (ch === '[' && text.startsWith(MATH_BLOCK_PREFIX, i)) {
      const end = text.indexOf(']', i);
      if (end !== -1) {
        const idx = parseInt(text.slice(i + MATH_BLOCK_PREFIX.length, end), 10);
        if (!isNaN(idx) && displayBlocks[idx] !== undefined) {
          out += `<div class="mm-display">${renderMath(displayBlocks[idx], true)}</div>`;
          i = end + 1;
          continue;
        }
      }
    }

    // **bold**
    if (ch === '*' && text[i + 1] === '*') {
      const end = text.indexOf('**', i + 2);
      if (end !== -1 && end > i + 2) {
        out += `<strong>${renderInline(text.slice(i + 2, end), displayBlocks)}</strong>`;
        i = end + 2;
        continue;
      }
    }

    // *italic*
    if (ch === '*') {
      const end = text.indexOf('*', i + 1);
      if (end !== -1 && end > i + 1 && !text.slice(i + 1, end).includes('\n')) {
        out += `<em>${renderInline(text.slice(i + 1, end), displayBlocks)}</em>`;
        i = end + 1;
        continue;
      }
    }

    // `code`
    if (ch === '`') {
      const end = text.indexOf('`', i + 1);
      if (end !== -1) {
        out += `<code>${escapeHtml(text.slice(i + 1, end))}</code>`;
        i = end + 1;
        continue;
      }
    }

    // [label](url)
    if (ch === '[') {
      const close = text.indexOf(']', i);
      if (
        close !== -1 &&
        text[close + 1] === '(' &&
        text.indexOf(')', close) !== -1 &&
        !text.startsWith(MATH_BLOCK_PREFIX, i)
      ) {
        const urlEnd = text.indexOf(')', close);
        const label = text.slice(i + 1, close);
        const url = text.slice(close + 2, urlEnd);
        out += `<a href="${escapeHtml(url)}" target="_blank" rel="noreferrer">${renderInline(label, displayBlocks)}</a>`;
        i = urlEnd + 1;
        continue;
      }
    }

    // inline math \( ... \)
    if (ch === '\\' && text[i + 1] === '(') {
      const end = text.indexOf('\\)', i + 2);
      if (end !== -1) {
        out += renderMath(text.slice(i + 2, end), false);
        i = end + 2;
        continue;
      }
    }

    // inline math $ ... $ (single line)
    if (ch === '$' && text[i + 1] !== undefined && text[i + 1] !== '$') {
      const end = findInlineMathEnd(text, i + 1);
      if (end !== -1) {
        const body = text.slice(i + 1, end);
        if (looksLikeMath(body)) {
          out += renderMath(body, false);
          i = end + 1;
          continue;
        }
      }
    }

    out += escapeHtml(ch);
    i++;
  }

  return out;
}

// ─── Block rendering ─────────────────────────────────────────────────

function blockToHtml(block: Block, displayBlocks: string[], listStart = 1): string {
  switch (block.type) {
    case 'header': {
      const level = Math.min(Math.max(block.level, 1), 6);
      return `<h${level}>${renderInline(block.text, displayBlocks)}</h${level}>`;
    }
    case 'hr':
      return '<hr/>';
    case 'code':
      return `<pre><code>${block.lines.map(escapeHtml).join('\n')}</code></pre>`;
    case 'quote':
      return `<blockquote>${block.lines
        .map((l) => renderInline(l, displayBlocks) || '<br/>')
        .join('<br/>')}</blockquote>`;
    case 'list': {
      const tag = block.ordered ? 'ol' : 'ul';
      const items = block.items
        .map((item) => `<li>${renderInline(item, displayBlocks)}</li>`)
        .join('');
      const startAttr = block.ordered && listStart > 1 ? ` start="${listStart}"` : '';
      return `<${tag}${startAttr}>${items}</${tag}>`;
    }
    case 'table': {
      const header = block.rows[0] ?? [];
      const numCols = Math.max(1, header.length);
      const pad = (row: string[]) =>
        Array.from({ length: numCols }, (_, c) => row[c] ?? '');
      const head = `<thead><tr>${pad(header)
        .map((c) => `<th>${renderInline(c, displayBlocks)}</th>`)
        .join('')}</tr></thead>`;
      const body = block.rows
        .slice(1)
        .map(
          (row) =>
            `<tr>${pad(row)
              .map((c) => `<td>${renderInline(c, displayBlocks)}</td>`)
              .join('')}</tr>`,
        )
        .join('');
      return `<table>${head}<tbody>${body}</tbody></table>`;
    }
    case 'text':
    default: {
      const inner = block.lines
        .map((l) => renderInline(l, displayBlocks))
        .filter((html) => html !== '')
        .join('<br/>');
      return inner ? `<p>${inner}</p>` : '';
    }
  }
}

// ─── Component ───────────────────────────────────────────────────────

// React Native treats numeric lineHeight/fontSize as px; React DOM appends
// px to numeric fontSize but treats numeric lineHeight as a unitless
// multiplier (21 => 21x the font size!). Normalize to px strings so the
// web bubble matches native sizing.
function toPx(v: number | string | undefined): string | undefined {
  if (v === undefined) return undefined;
  return typeof v === 'number' ? `${v}px` : v;
}

export function MathMarkdownText({
  text,
  fontSize = 13.5,
  color: incomingColor,
  lineHeight = 21,
  fontWeight = '400',
  style,
  fontFamily,
  boldFontFamily,
}: MathMarkdownTextProps) {
  if (!text) return null;

  const { palette } = useTheme();
  // Explicit color wins (e.g. white on teal user bubbles); otherwise follow
  // the theme so AI content is readable in dark mode.
  const color = incomingColor ?? palette.text;

  ensureStyles();
  // Safety net before extraction: canonicalise delimiters the model was told
  // not to use (\(, \[, \\(...\\)) and convert stray bare LaTeX that would
  // otherwise leak into the chat as raw text. Delimited math is left intact
  // for the KaTeX path below (preserveDelimited).
  const protectedText = renderLatex(mathNormalise(text), { preserveDelimited: true });
  const { text: cleaned, blocks } = extractDisplayMath(protectedText);
  const mdBlocks = parseBlocks(cleaned);
  // Same running-number fix as native (see markdown-text.tsx): consecutive
  // ordered-list blocks interrupted only by paragraphs share one counter.
  let listN = 0;
  const html = mdBlocks.map((b) => {
    let start = 1;
    if (b.type === 'list' && b.ordered) {
      start = listN + 1;
      listN += b.items.length;
    } else if (b.type !== 'text') {
      listN = 0;
    }
    return blockToHtml(b, blocks, start);
  }).join('');

  const extraStyle =
    style && typeof style === 'object' && !Array.isArray(style) ? style : undefined;

  // Roboto is loaded via Google Fonts <link> in app/+html.tsx. Native gets
  // exact family names; on web the family name doubles as the "use Roboto"
  // flag and maps to the web stack (weights come through fontWeight).
  const webFamily =
    fontFamily || boldFontFamily
      ? "'Roboto', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
      : undefined;

  return (
    <div
      className="mm-root"
      style={{
        fontSize: toPx(fontSize),
        color,
        lineHeight: toPx(lineHeight),
        fontWeight,
        fontFamily: webFamily,
        // Theme variables for the injected stylesheet (fallbacks keep light
        // mode identical if this renders outside a ThemeProvider).
        ['--mm-heading' as any]: palette.text,
        ['--mm-code-fg' as any]: palette.primaryDark,
        ['--mm-pre-bg' as any]: palette.card,
        ['--mm-pre-border' as any]: palette.tintBorder,
        ['--mm-link' as any]: palette.primary,
        ['--mm-quote-fg' as any]: palette.muted,
        ['--mm-zebra' as any]: palette.card,
        // Plain divs inside RN-Web flex parents default to shrinkable with
        // auto minimums; lock to content sizing like the native <View>.
        flexShrink: 0,
        minWidth: 0,
        ...extraStyle,
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
