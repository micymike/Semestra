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

import React, { useRef, useState } from 'react';
import katex from 'katex';
// KaTeX CSS (incl. webfonts) is loaded via CDN <link> in app/+html.tsx —
// importing 'katex/dist/katex.min.css' here makes Metro warn
// "Importing local resources in CSS is not supported yet" and drops the fonts.
import { useTheme } from '@/contexts/theme-context';
import { parseBlocks, type Block } from './markdown-text';
import type { CitePreviewEntry, MathMarkdownTextProps } from './math-markdown.types';
import { looksLikeMath, renderLatex } from '@/lib/latex-renderer';
import { MATH_BLOCK_PREFIX, extractDisplayMath, findInlineMathEnd } from '@/lib/math-display';
import { mathNormalise } from '@/lib/math-normalize';
export { extractDisplayMath };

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
    .mm-cite {
      display: inline-block; min-width: 1.3em; text-align: center;
      font-size: 0.72em; font-weight: 800; line-height: 1.5;
      color: #0F766E; border: 1px solid #0F766E; border-radius: 999px;
      background: rgba(20,184,166,0.10); padding: 0 5px; margin: 0 1px;
      cursor: pointer; vertical-align: 2px; user-select: none;
    }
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
      // Bare [N] — NotebookLM-style source citation chip (tap → source sheet).
      const citeMatch = text.slice(i).match(/^\[(\d{1,2})\](?!\()/);
      if (citeMatch) {
        out += `<span class="mm-cite" data-cite="${citeMatch[1]}">${citeMatch[1]}</span>`;
        i += citeMatch[0].length;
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
        } else {
          // Rejected span (currency/prose): escape and emit the WHOLE span.
          // Falling through would emit only the opener `$` and let the
          // closing `$` be reinterpreted as a phantom opener pairing with a
          // later `$`, swallowing prose into a math span.
          out += escapeHtml(text.slice(i, end + 1));
        }
        i = end + 1;
        continue;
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
  onCitePress,
  citePreview,
}: MathMarkdownTextProps) {
  const { palette } = useTheme();
  const [citeHover, setCiteHover] = useState<{ n: number; left: number; top: number } | null>(null);
  const citeHoverRef = useRef<HTMLDivElement | null>(null);
  if (!text) return null;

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

  // NotebookLM-style hover preview: a non-interactive floating card showing
  // what the cited source actually says. Delegated mouseover/out on the root
  // (chips are innerHTML), pointer-events:none so it never steals the hover
  // or blocks the tap that opens the full source sheet.
  const CITE_CARD_W = 320;
  const CITE_CARD_H = 170;
  const previewFor = (n: number): CitePreviewEntry | null => {
    const entry = citePreview?.[n - 1];
    if (!entry || (!entry.title && !entry.excerpt)) return null;
    return entry;
  };
  const showCiteHover = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!citePreview) return;
    const el = (e.target as HTMLElement)?.closest?.('[data-cite]') as HTMLElement | null;
    if (!el) return;
    const n = parseInt(el.getAttribute('data-cite') || '', 10);
    if (isNaN(n) || !previewFor(n)) return;
    const rect = el.getBoundingClientRect();
    const left = Math.min(Math.max(8, rect.left), window.innerWidth - CITE_CARD_W - 8);
    const below = rect.bottom + 6;
    const top = below + CITE_CARD_H > window.innerHeight ? Math.max(8, rect.top - CITE_CARD_H - 6) : below;
    setCiteHover((prev) => (prev && prev.n === n ? prev : { n, left, top }));
  };
  const hideCiteHover = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = (e.target as HTMLElement)?.closest?.('[data-cite]');
    if (!el) return;
    const n = parseInt(el.getAttribute('data-cite') || '', 10);
    setCiteHover((prev) => (prev && prev.n === n ? null : prev));
  };
  const hoverEntry = citeHover ? previewFor(citeHover.n) : null;

  // Roboto is loaded via Google Fonts <link> in app/+html.tsx. Native gets
  // exact family names; on web the family name doubles as the "use Roboto"
  // flag and maps to the web stack (weights come through fontWeight).
  const webFamily =
    fontFamily || boldFontFamily
      ? "'Roboto', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
      : undefined;

  return (
    <>
      <div
        className="mm-root"
        onClick={(e) => {
          if (!onCitePress) return;
          const el = (e.target as HTMLElement)?.closest?.('[data-cite]');
          if (!el) return;
          const n = parseInt(el.getAttribute('data-cite') || '', 10);
          if (!isNaN(n)) onCitePress(n);
        }}
        onMouseOver={showCiteHover}
        onMouseOut={hideCiteHover}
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
      {citeHover && hoverEntry && (
        <div
          ref={citeHoverRef}
          style={{
            position: 'fixed',
            left: citeHover.left,
            top: citeHover.top,
            zIndex: 9999,
            pointerEvents: 'none',
            width: CITE_CARD_W,
            maxWidth: window.innerWidth - 16,
            background: palette.card,
            color: palette.text,
            border: `1px solid ${palette.tintBorder}`,
            borderRadius: 10,
            padding: '10px 12px',
            boxShadow: '0 8px 24px rgba(0,0,0,0.18)',
            fontSize: 12,
            lineHeight: '17px',
          }}
        >
          {hoverEntry.title && (
            <div style={{ fontWeight: 700, color: palette.primaryDark, marginBottom: 4 }}>
              {hoverEntry.title}
            </div>
          )}
          {hoverEntry.excerpt && (
            <div
              style={{
                color: palette.muted,
                display: '-webkit-box',
                WebkitLineClamp: 5,
                WebkitBoxOrient: 'vertical' as any,
                overflow: 'hidden',
              }}
            >
              {hoverEntry.excerpt.slice(0, 320)}
            </div>
          )}
        </div>
      )}
    </>
  );
}
