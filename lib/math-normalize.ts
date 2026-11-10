/**
 * math-normalize.ts
 *
 * Normalise LaTeX delimiters coming from an LLM into the single contract the
 * renderers support:  $...$  inline,  $$...$$  display.
 *
 * Why: models are told to use $ / $$ but still emit \( \), \[ \], and —
 * because they copy few-shot examples that travel inside JSON strings — the
 * double-backslash variants \\( \\) \\[ \\]. The web renderer never touches
 * those, so raw LaTeX leaks into the chat as text. This runs BEFORE any
 * rendering, on both platforms, in both the live and the historical path.
 *
 * Hard rules the implementation must respect:
 *   - Never touch fenced code blocks (``` / ~~~) or inline `code spans`.
 *   - A delimiter is only converted when its matching closer exists — a lone
 *     \( must not silently become a bare $ and corrupt the rest of the text.
 *   - \\ alone is a LaTeX rowbreak (matrices, align), never a delimiter pair.
 *   - Idempotent: normalising already-normalised text is a no-op.
 *
 * Nothing here throws: unknown input goes through unchanged.
 */

interface Occurrence {
  /** index in the scanned segment */
  start: number;
  /** index just past the delimiter run (run + delimiter char) */
  end: number;
  /** number of leading backslashes (1 = \(, 2 = \\() */
  slashes: number;
  isClose: boolean;
  kind: 'bracket' | 'paren';
}

const BACKSLASH = '\\';
const MATRIX_ENV = '(?:matrix|pmatrix|bmatrix|Bmatrix|vmatrix|Vmatrix|smallmatrix)';

/** Remove unescaped `$` characters inside a matrix environment. They are not
 * valid matrix syntax and models sometimes accidentally emit them between
 * cells/rows, which makes KaTeX reject the entire matrix. Escaped `\$` stays. */
function removeStrayMatrixDollars(environment: string): string {
  let out = '';
  for (let i = 0; i < environment.length; i++) {
    if (environment[i] !== '$') {
      out += environment[i];
      continue;
    }

    let slashCount = 0;
    for (let j = i - 1; j >= 0 && environment[j] === BACKSLASH; j--) slashCount++;
    if (slashCount % 2 === 1) out += '$';
  }
  return out;
}

/**
 * Repair a common malformed model response: a matrix wrapped in single-dollar
 * inline delimiters, sometimes with another stray `$` inside the environment.
 * Matrices are display content, so canonicalise that wrapper to `$$...$$`.
 */
function repairMatrixMath(segment: string): string {
  const matrixPattern = new RegExp(`\\\\begin\\{(${MATRIX_ENV})\\}[\\s\\S]*?\\\\end\\{\\1\\}`, 'g');
  const cleaned = segment.replace(matrixPattern, removeStrayMatrixDollars);
  // Models wrap the whole expression, not just the environment: `$2I=\begin{...}$`
  // or `$\begin{...}.$`. Allow a short prefix/suffix inside the span, but never
  // whitespace — that keeps two independent `$...$` spans on one line from being
  // merged into a single display block.
  const wrappedMatrixPattern = new RegExp(
    `(^|[^$])\\$([^$\\s]*?\\\\begin\\{(${MATRIX_ENV})\\}[\\s\\S]*?\\\\end\\{\\3\\}[^$\\s]*?)\\$(?!\\$)`,
    'g',
  );
  return cleaned.replace(wrappedMatrixPattern, (_match, prefix: string, body: string) =>
    `${prefix}$$${body}$$`,
  );
}

/** Collect \( \) \\( \\) \\[ \\] occurrences outside code regions. */
function collectOccurrences(segment: string): Occurrence[] {
  const found: Occurrence[] = [];
  let i = 0;
  const n = segment.length;

  while (i < n) {
    if (segment[i] !== BACKSLASH) {
      i++;
      continue;
    }

    // Count the run of backslashes (capped — a huge run is not math).
    let run = 0;
    while (i + run < n && segment[i + run] === BACKSLASH && run < 8) run++;

    const c = segment[i + run];

    // In matrix/alignment LaTeX, `\\[4pt]` means “break the row and add
    // 4pt of vertical space”. It is not the model's escaped display opener
    // `\\[`. Treat a bracket followed by a TeX dimension as row spacing.
    if (run === 2 && c === '[') {
      const rowSpacing = /^\[\s*[-+]?(?:\d+(?:\.\d*)?|\.\d+)\s*(?:pt|em|ex|mu|mm|cm|in|pc|bp|dd|cc)\s*\]/i.exec(
        segment.slice(i + run),
      );
      if (rowSpacing) {
        i += run + rowSpacing[0].length;
        continue;
      }
    }

    if ((c === '(' || c === ')' || c === '[' || c === ']') && (run === 1 || run === 2)) {
      found.push({
        start: i,
        end: i + run + 1,
        slashes: run,
        isClose: c === ')' || c === ']',
        kind: c === '(' || c === ')' ? 'paren' : 'bracket',
      });
      i += run + 1;
      continue;
    }

    // Not a delimiter — keep the run verbatim (covers `\\` rowbreaks).
    // Skip it escaped-pair style so `\(` after a lone `\` is not re-read.
    i += Math.min(run, 2);
  }

  return found;
}

/**
 * Pair opens with closers of the same kind, tolerating a mixed backslash
 * count (`\( x \\)` still pairs — model inconsistency is the bug being fixed).
 */
function pairOccurrences(occurrences: Occurrence[]): [Occurrence, Occurrence][] {
  const pairs: [Occurrence, Occurrence][] = [];
  const openStack: Record<string, Occurrence[]> = { paren: [], bracket: [] };

  for (const occ of occurrences) {
    if (!occ.isClose) {
      openStack[occ.kind].push(occ);
      continue;
    }
    const open = openStack[occ.kind].pop();
    if (open) pairs.push([open, occ]);
  }
  return pairs;
}

/**
 * Split text into [plain, code] regions so delimiters inside fenced blocks
 * and inline code spans are never transformed.
 */
function codeAwareSegments(
  text: string,
  visit: (segment: string, isCode: boolean) => string,
): string {
  let out = '';
  let i = 0;
  const n = text.length;

  while (i < n) {
    // Fenced code block (``` or ~~~ starting a line)
    if (
      text[i] === '`' || text[i] === '~'
    ) {
      const fenceChar = text[i];
      let marker = '';
      let j = i;
      while (j < n && (text[j] === fenceChar || text.slice(j, j + 1) === fenceChar) && marker.length < 3) {
        if (text[j] === fenceChar) marker += fenceChar;
        j++;
      }
      const atLineStart = i === 0 || text[i - 1] === '\n';
      if (atLineStart && marker.length >= 3) {
        const end = text.indexOf(marker, j);
        const close = end === -1 ? n : end + marker.length;
        out += visit(text.slice(i, close), true);
        i = close;
        continue;
      }
    }

    // Inline code span: one backtick opens, same line's next backtick closes
    if (text[i] === '`') {
      const end = text.indexOf('`', i + 1);
      const close = end === -1 ? n : end + 1;
      out += visit(text.slice(i, close), true);
      i = close;
      continue;
    }

    // Plain run up to the next fence/backtick candidate
    let k = i;
    while (k < n && text[k] !== '`') k++;
    out += visit(text.slice(i, k), false);
    i = k;
  }

  return out;
}

/**
 * Replace each taught pair with its canonical delimiter.
 */
function convertSegment(segment: string): string {
  if (segment.indexOf(BACKSLASH) === -1) return segment;
  segment = repairMatrixMath(segment);
  const occurrences = collectOccurrences(segment);
  if (occurrences.length === 0) return segment;

  const pairs = pairOccurrences(occurrences);
  // Rebuild from the end so earlier indices stay valid.
  const replacements = new Map<number, string>();
  for (const [open, close] of pairs) {
    const isDisplay = open.kind === 'bracket'; // \( inline, \[ display
    replacements.set(open.start, isDisplay ? '$$' : '$');
    replacements.set(close.start, isDisplay ? '$$' : '$');
  }
  if (replacements.size === 0) return segment;

  let out = '';
  let i = 0;
  while (i < segment.length) {
    const repl = replacements.get(i);
    if (repl !== undefined) {
      const occ = occurrences.find((o) => o.start === i);
      if (occ) {
        out += repl;
        i = occ.end;
        continue;
      }
    }
    out += segment[i];
    i++;
  }

  // Matrices that arrived as `\(...\)` only became `$...$` just now, so the
  // repair above could not see them. Canonicalise again so a matrix never
  // stays single-dollar wrapped — the web extractor lifts bare environments
  // out of inline spans and would leave the `$` behind as literal text.
  return repairMatrixMath(out);
}

const SCRIPT_BODY = String.raw`(?:[A-Za-z0-9,+*/=.-]|\\[A-Za-z]+){1,24}`;
// A script "part": an optional markdown-escape backslash + _ or ^,
// followed by a braced group or 1-16 bare chars. Models emit F_x, F\_x,
// F_{x} interchangeably; all mean the same thing.
// NOTE: no lookbehind here — Hermes (React Native) doesn't support it,
// so we use a consumable prefix group like the original code did.
const SCRIPT_PART = String.raw`(?:\\?[_^](?:\{(?:[A-Za-z0-9,+*/=.-]|\\[A-Za-z]+){1,16}\}|[A-Za-z0-9]{1,16}))`;
// A mid-token letter that starts another script, e.g. the B in A_xB_y.
// Zero-width lookahead (supported on Hermes): must be followed by a script opener.
const MID_LETTER = String.raw`[A-Za-z](?=\\?[_^])`;
const BARE_SCRIPT_ATOM = `(?:\\([^)\\n]+\\)\\^\\{${SCRIPT_BODY}\\}|[A-Za-z](?:${SCRIPT_PART}|${MID_LETTER})+|[A-Za-z]\\^\\{${SCRIPT_BODY}\\})`;
const BARE_SCRIPT_TOKEN = new RegExp(
  `(^|[^\\w$])(${BARE_SCRIPT_ATOM})(?![\\w$])`,
  'g',
);

/** Normalize simple unbraced multi-character subscripts before KaTeX/Unicode conversion. */
function braceBareSubscripts(tex: string): string {
  return tex.replace(/(^|[^\w$])([A-Za-z])_([A-Za-z0-9]{2,16})(?![\w])/g, '$1$2_{$3}');
}

function isEscapedAt(text: string, index: number): boolean {
  let slashCount = 0;
  for (let i = index - 1; i >= 0 && text[i] === BACKSLASH; i--) slashCount++;
  return slashCount % 2 === 1;
}

/**
 * Models sometimes emit TeX-like `M_ij` or `(-1)^{i+j}` directly in prose,
 * without `$...$`. The renderers correctly treat that as ordinary text, so
 * make these unmistakable script atoms inline math. Existing delimited math is
 * preserved (apart from bracing unambiguous multi-character subscripts).
 */
function normalizeBareScriptNotation(segment: string): string {
  const renderProse = (plain: string) => plain.replace(BARE_SCRIPT_TOKEN, (_match: string, prefix: string, token: string) => {
    // Strip markdown-escape backslashes: F\_x means F_x, F\_{x} means F_{x}.
    const clean = token.replace(/\\([_^])/g, '$1');
    // Brace ALL unbraced multi-char subscripts globally (A_xB_y -> A_{x}B_{y}),
    // but leave already-braced _{..} alone (next char is {, not alnum).
    // Trailing (?![\w]) is load-bearing: without it, A_xB_y braces as A_{xB},
    // merging two scripts into one subscript. _ is \w so this also blocks
    // runs that continue into another _script.
    const withBracedSubscript = clean.replace(/([A-Za-z])_([A-Za-z0-9]{2,16})(?![\w])/g, '$1_{$2}');
    return `${prefix}$${withBracedSubscript}$`;
  });

  let out = '';
  let plainStart = 0;
  let i = 0;
  while (i < segment.length) {
    if (segment[i] !== '$' || isEscapedAt(segment, i)) {
      i++;
      continue;
    }

    const delimiter = segment.startsWith('$$', i) ? '$$' : '$';
    let close = -1;
    for (let j = i + delimiter.length; j < segment.length; j++) {
      if (segment[j] === '\\') { j++; continue; }
      if (delimiter === '$$' ? segment.startsWith('$$', j) : segment[j] === '$' && segment[j + 1] !== '$') {
        close = j;
        break;
      }
    }
    if (close === -1) {
      i += delimiter.length;
      continue;
    }

    out += renderProse(segment.slice(plainStart, i));
    const body = segment.slice(i + delimiter.length, close);
    out += `${delimiter}${braceBareSubscripts(body)}${delimiter}`;
    i = close + delimiter.length;
    plainStart = i;
  }

  return out + renderProse(segment.slice(plainStart));
}

/**
 * Canonicalise math delimiters in LLM output:
 *   \( x \) and \\( x \\)      →  $x$
 *   \[ x \] and \\[ x \\]      →  $$x$$
 *
 * Left alone: fenced code, inline code spans, unpaired delimiters,
 * `\\` rowbreaks, currency, everything already using $ / $$.
 */
export function mathNormalise(text: string): string {
  if (!text) return text;
  return codeAwareSegments(text, (segment, isCode) => {
    if (isCode) return segment;
    const converted = segment.indexOf(BACKSLASH) === -1 ? segment : convertSegment(segment);
    return normalizeBareScriptNotation(converted);
  });
}

export default mathNormalise;
