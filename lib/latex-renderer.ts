/**
 * renderLatex.ts
 *
 * Convert LaTeX math coming from an LLM into readable plain-text/Unicode
 * suitable for a React Native <Text> element.
 *
 * Handles:
 *   - delimiters: \( ... \), \[ ... \], $ ... $, $$ ... $$, and bare
 *     \begin{env} ... \end{env} blocks
 *   - brace groups, nested commands, recursive arguments
 *   - fractions, roots, accents, binomials, delimiters (\left / \right)
 *   - super/subscripts with Unicode mapping and safe fallbacks
 *   - environments (matrix family, cases, align, array, ...)
 *   - stray LaTeX commands left outside any math delimiter
 *
 * Nothing here throws: unknown input degrades to something readable.
 */

/* ------------------------------------------------------------------ *
 * Tables
 * ------------------------------------------------------------------ */

const GREEK: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε',
  zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'ϑ', iota: 'ι', kappa: 'κ',
  lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', omicron: 'ο', pi: 'π', varpi: 'ϖ',
  rho: 'ρ', varrho: 'ϱ', sigma: 'σ', varsigma: 'ς', tau: 'τ', upsilon: 'υ',
  phi: 'φ', varphi: 'ϕ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Alpha: 'Α', Beta: 'Β', Gamma: 'Γ', Delta: 'Δ', Epsilon: 'Ε', Zeta: 'Ζ',
  Eta: 'Η', Theta: 'Θ', Iota: 'Ι', Kappa: 'Κ', Lambda: 'Λ', Mu: 'Μ', Nu: 'Ν',
  Xi: 'Ξ', Omicron: 'Ο', Pi: 'Π', Rho: 'Ρ', Sigma: 'Σ', Tau: 'Τ',
  Upsilon: 'Υ', Phi: 'Φ', Chi: 'Χ', Psi: 'Ψ', Omega: 'Ω',
};

const SYMBOLS: Record<string, string> = {
  // sets / logic
  in: '∈', notin: '∉', ni: '∋', subset: '⊂', supset: '⊃', subseteq: '⊆',
  supseteq: '⊇', subsetneq: '⊊', supsetneq: '⊋', cup: '∪', cap: '∩',
  bigcup: '⋃', bigcap: '⋂', emptyset: '∅', varnothing: '∅', setminus: '\\',
  complement: '∁', forall: '∀', exists: '∃', nexists: '∄', neg: '¬', lnot: '¬',
  land: '∧', wedge: '∧', lor: '∨', vee: '∨', bigwedge: '⋀', bigvee: '⋁',
  therefore: '∴', because: '∵', models: '⊨', vdash: '⊢', dashv: '⊣',
  top: '⊤', bot: '⊥',

  // relations
  leq: '≤', le: '≤', geq: '≥', ge: '≥', neq: '≠', ne: '≠', approx: '≈',
  sim: '∼', simeq: '≃', cong: '≅', equiv: '≡', propto: '∝', asymp: '≍',
  ll: '≪', gg: '≫', prec: '≺', succ: '≻', preceq: '⪯', succeq: '⪰',
  perp: '⊥', parallel: '∥', nparallel: '∦', mid: '∣', nmid: '∤',
  doteq: '≐', leqslant: '≤', geqslant: '≥',

  // arrows
  to: '→', gets: '←', mapsto: '↦', rightarrow: '→', leftarrow: '←',
  leftrightarrow: '↔', uparrow: '↑', downarrow: '↓', updownarrow: '↕',
  Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', Uparrow: '⇑',
  Downarrow: '⇓', implies: '⟹', impliedby: '⟸', iff: '⟺',
  longrightarrow: '⟶', longleftarrow: '⟵', longleftrightarrow: '⟷',
  Longrightarrow: '⟹', Longleftarrow: '⟸', Longleftrightarrow: '⟺',
  hookrightarrow: '↪', hookleftarrow: '↩', rightharpoonup: '⇀',
  nearrow: '↗', searrow: '↘', swarrow: '↙', nwarrow: '↖',

  // operators
  pm: '±', mp: '∓', cdot: '·', times: '×', div: '÷', ast: '∗', star: '⋆',
  circ: '∘', bullet: '•', oplus: '⊕', ominus: '⊖', otimes: '⊗', oslash: '⊘',
  odot: '⊙', dagger: '†', ddagger: '‡', amalg: '⨿', uplus: '⊎',
  sum: '∑', prod: '∏', coprod: '∐', int: '∫', iint: '∬', iiint: '∭',
  oint: '∮', sqrt: '√', surd: '√', partial: '∂', nabla: '∇', infty: '∞',
  aleph: 'ℵ', hbar: 'ℏ', ell: 'ℓ', wp: '℘', Re: 'ℜ', Im: 'ℑ', imath: 'ı',
  jmath: 'ȷ', angle: '∠', measuredangle: '∡', triangle: '△', square: '□',
  diamond: '⋄', flat: '♭', sharp: '♯', natural: '♮', checkmark: '✓',
  degree: '°', prime: '′', dprime: '″', percent: '%',

  // dots & misc
  ldots: '…', dots: '…', cdots: '⋯', vdots: '⋮', ddots: '⋱',
  langle: '⟨', rangle: '⟩', lfloor: '⌊', rfloor: '⌋', lceil: '⌈', rceil: '⌉',
  lVert: '‖', rVert: '‖', Vert: '‖', vert: '|',
  lvert: '|', rvert: '|',
  backslash: '\\',
  textbackslash: '\\', S: '§', P: '¶', copyright: '©', pounds: '£',
  cdotp: '·', colon: ':', quad: '  ', qquad: '    ', space: ' ', enspace: ' ',
  thinspace: ' ', nobreakspace: ' ',
};

/** Commands rendered as their own literal name (function-like operators). */
const FUNCTIONS = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc',
  'arcsin', 'arccos', 'arctan', 'arccot',
  'sinh', 'cosh', 'tanh', 'coth',
  'log', 'ln', 'lg', 'exp', 'lim', 'limsup', 'liminf',
  'max', 'min', 'sup', 'inf', 'arg', 'deg', 'det', 'dim', 'gcd', 'lcm',
  'hom', 'ker', 'Pr', 'mod', 'bmod',
]);

const BLACKBOARD: Record<string, string> = {
  R: 'ℝ', C: 'ℂ', Z: 'ℤ', N: 'ℕ', Q: 'ℚ', P: 'ℙ', H: 'ℍ', E: '𝔼', F: '𝔽',
  A: '𝔸', B: '𝔹', D: '𝔻', G: '𝔾', K: '𝕂', S: '𝕊', T: '𝕋', V: '𝕍',
  '1': '𝟙', '0': '𝟘',
};

const SUPERSCRIPT: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶',
  '7': '⁷', '8': '⁸', '9': '⁹',
  '+': '⁺', '-': '⁻', '−': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', '.': '.',
  ',': ',', ' ': ' ', '/': 'ᐟ',
  a: 'ᵃ', b: 'ᵇ', c: 'ᶜ', d: 'ᵈ', e: 'ᵉ', f: 'ᶠ', g: 'ᵍ', h: 'ʰ', i: 'ⁱ',
  j: 'ʲ', k: 'ᵏ', l: 'ˡ', m: 'ᵐ', n: 'ⁿ', o: 'ᵒ', p: 'ᵖ', r: 'ʳ', s: 'ˢ',
  t: 'ᵗ', u: 'ᵘ', v: 'ᵛ', w: 'ʷ', x: 'ˣ', y: 'ʸ', z: 'ᶻ',
  A: 'ᴬ', B: 'ᴮ', D: 'ᴰ', E: 'ᴱ', G: 'ᴳ', H: 'ᴴ', I: 'ᴵ', J: 'ᴶ', K: 'ᴷ',
  L: 'ᴸ', M: 'ᴹ', N: 'ᴺ', O: 'ᴼ', P: 'ᴾ', R: 'ᴿ', T: 'ᵀ', U: 'ᵁ', V: 'ⱽ',
  W: 'ᵂ',
  β: 'ᵝ', γ: 'ᵞ', δ: 'ᵟ', θ: 'ᶿ', φ: 'ᵠ', χ: 'ᵡ',
  '°': '°', '′': '′', '″': '″', '∘': '°', '*': '*',
};

const SUBSCRIPT: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆',
  '7': '₇', '8': '₈', '9': '₉',
  '+': '₊', '-': '₋', '−': '₋', '=': '₌', '(': '₍', ')': '₎', ',': ',',
  ' ': ' ',
  a: 'ₐ', e: 'ₑ', h: 'ₕ', i: 'ᵢ', j: 'ⱼ', k: 'ₖ', l: 'ₗ', m: 'ₘ', n: 'ₙ',
  o: 'ₒ', p: 'ₚ', r: 'ᵣ', s: 'ₛ', t: 'ₜ', u: 'ᵤ', v: 'ᵥ', x: 'ₓ',
  β: 'ᵦ', γ: 'ᵧ', ρ: 'ᵨ', φ: 'ᵩ', χ: 'ᵪ',
};

/** Commands that swallow exactly one argument and render it unchanged. */
const PASSTHROUGH_ONE_ARG = new Set([
  'text', 'textrm', 'textnormal', 'textbf', 'textit', 'textsf', 'texttt',
  'textmd', 'textup', 'mbox', 'hbox', 'emph', 'mathrm', 'mathbf', 'mathit',
  'mathsf', 'mathtt', 'mathnormal', 'mathcal', 'mathscr', 'mathfrak',
  'boldsymbol', 'bm', 'pmb', 'operatorname', 'mathop', 'mathbin', 'mathrel',
  'underbrace', 'overbrace', 'cancel', 'bcancel', 'xcancel', 'substack',
  'phantom', 'hphantom', 'vphantom', 'ensuremath', 'unboldmath',
]);

/** Commands with no argument that produce nothing. */
const IGNORED = new Set([
  'limits', 'nolimits', 'displaystyle', 'textstyle', 'scriptstyle',
  'scriptscriptstyle', 'nonumber', 'notag', 'noalign', 'rm', 'bf', 'it',
  'sf', 'tt', 'rmfamily', 'bfseries', 'itshape', 'small', 'large', 'Large',
  'LARGE', 'huge', 'Huge', 'tiny', 'footnotesize', 'normalsize', 'centering',
  'allowbreak', 'medspace', 'negthinspace', 'negmedspace', 'negthickspace',
]);

/** Commands that take one argument which is discarded entirely. */
const DROP_ONE_ARG = new Set(['label', 'tag', 'ref', 'eqref', 'hspace', 'vspace', 'raisebox']);

const ACCENTS: Record<string, string> = {
  hat: '\u0302', widehat: '\u0302', check: '\u030C', breve: '\u0306',
  acute: '\u0301', grave: '\u0300', tilde: '\u0303', widetilde: '\u0303',
  bar: '\u0304', overline: '\u0304', underline: '\u0332', dot: '\u0307',
  ddot: '\u0308', dddot: '\u20DB', vec: '\u20D7', overrightarrow: '\u20D7',
  overleftarrow: '\u20D6', mathring: '\u030A',
};

const DELIM_COMMANDS = new Set([
  'left', 'right', 'big', 'Big', 'bigg', 'Bigg',
  'bigl', 'Bigl', 'biggl', 'Biggl', 'bigr', 'Bigr', 'biggr', 'Biggr',
  'middle',
]);

const TWO_ARG = new Set([
  'frac', 'dfrac', 'tfrac', 'cfrac', 'binom', 'dbinom', 'tbinom',
  'color', 'textcolor', 'stackrel', 'overset', 'underset',
]);

/* ------------------------------------------------------------------ *
 * Parser
 * ------------------------------------------------------------------ */

/** Internal sentinels for table cells / row breaks. */
const CELL = '\u0001';
const ROW = '\u0002';

interface State {
  s: string;
  i: number;
  /**
   * "bare" mode: we are outside math delimiters, so only well-known LaTeX
   * commands are touched. Braces, ^ and _ are left alone so that ordinary
   * prose (snake_case, JSON, code) is not mangled.
   */
  bare: boolean;
  depth: number;
}

function isLetter(c: string): boolean {
  return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z');
}

function isKnownCommand(name: string): boolean {
  return (
    GREEK[name] !== undefined ||
    SYMBOLS[name] !== undefined ||
    FUNCTIONS.has(name) ||
    ACCENTS[name] !== undefined ||
    TWO_ARG.has(name) ||
    PASSTHROUGH_ONE_ARG.has(name) ||
    IGNORED.has(name) ||
    DROP_ONE_ARG.has(name) ||
    DELIM_COMMANDS.has(name) ||
    name === 'sqrt' || name === 'root' || name === 'mathbb' ||
    name === 'begin' || name === 'end' || name === 'not' ||
    name === 'pmod' || name === 'over' || name === 'choose'
  );
}

function skipSpaces(st: State): void {
  while (st.i < st.s.length && (st.s[st.i] === ' ' || st.s[st.i] === '\t')) st.i++;
}

/** Read a raw `{...}` group without interpreting it. Returns null if absent. */
function readRawGroup(st: State): string | null {
  skipSpaces(st);
  if (st.s[st.i] !== '{') return null;
  let depth = 1;
  const start = ++st.i;
  while (st.i < st.s.length && depth > 0) {
    const c = st.s[st.i];
    if (c === '\\') { st.i += 2; continue; }
    if (c === '{') depth++;
    else if (c === '}') depth--;
    st.i++;
  }
  return st.s.slice(start, st.i - (depth === 0 ? 1 : 0));
}

/** Read an optional `[...]` argument. Returns null if absent. */
function readOptional(st: State): string | null {
  skipSpaces(st);
  if (st.s[st.i] !== '[') return null;
  const start = ++st.i;
  let depth = 1;
  while (st.i < st.s.length && depth > 0) {
    const c = st.s[st.i];
    if (c === '[') depth++;
    else if (c === ']') depth--;
    st.i++;
  }
  const raw = st.s.slice(start, st.i - (depth === 0 ? 1 : 0));
  return convertFragment(raw, st.bare);
}

/**
 * Read one argument: a brace group, a command, or a single character.
 * Always rendered recursively.
 */
function parseArg(st: State): string {
  skipSpaces(st);
  if (st.i >= st.s.length) return '';

  const wasBare = st.bare;
  st.bare = false; // inside a known command, always interpret fully
  let out = '';

  if (st.s[st.i] === '{') {
    st.i++;
    out = parseSequence(st, { stopBrace: true });
    if (st.s[st.i] === '}') st.i++;
  } else if (st.s[st.i] === '\\') {
    out = parseCommand(st);
  } else {
    out = st.s[st.i];
    st.i++;
  }

  st.bare = wasBare;
  return out;
}

function parseSequence(
  st: State,
  opts: { stopBrace?: boolean; env?: string } = {},
): string {
  let out = '';
  if (++st.depth > 80) { st.depth--; return st.s.slice(st.i); } // runaway guard

  while (st.i < st.s.length) {
    const c = st.s[st.i];

    if (c === '}' && opts.stopBrace) break;

    if (opts.env && c === '\\' && st.s.startsWith('\\end', st.i)) {
      const save = st.i;
      st.i += 4;
      const name = readRawGroup(st);
      if (name !== null) break;
      st.i = save;
    }

    if (c === '\\') {
      const r = parseCommand(st);
      // Commands like \pmod emit a leading space; the source usually has one
      // too ("b \pmod{6}"). Swallow one side so prose never gets "5  (mod 6)".
      out += (r.startsWith(' ') && out.endsWith(' ') ? r.slice(1) : r);
      continue;
    }

    if (c === '{') {
      if (st.bare) { out += c; st.i++; continue; }
      st.i++;
      out += parseSequence(st, { stopBrace: true });
      if (st.s[st.i] === '}') st.i++;
      continue;
    }

    if (c === '}') { st.i++; continue; } // stray closer

    if ((c === '^' || c === '_') && !st.bare) {
      st.i++;
      out += script(c, parseArg(st));
      continue;
    }

    if (c === '&' && !st.bare) { st.i++; out += CELL; continue; }
    if (c === '~' && !st.bare) { st.i++; out += ' '; continue; }
    if (c === '$' && !st.bare) { st.i++; continue; } // stray delimiter

    out += c;
    st.i++;
  }

  st.depth--;
  return out;
}

function parseCommand(st: State): string {
  const s = st.s;
  st.i++; // consume '\'
  if (st.i >= s.length) return '';

  const c = s[st.i];

  // Non-letter commands: escapes and spacing
  if (!isLetter(c)) {
    st.i++;
    switch (c) {
      case '\\': return st.bare ? '\n' : ROW;
      case ',': case ':': case ';': case '>': case ' ': return ' ';
      case '!': return '';
      case '{': case '}': case '%': case '$': case '&': case '#':
      case '_': case '-': return c;
      case '|': return '‖';
      case '\n': return '\n';
      default: return c;
    }
  }

  let j = st.i;
  while (j < s.length && isLetter(s[j])) j++;
  const name = s.slice(st.i, j);
  st.i = j;
  if (s[st.i] === '*') st.i++; // \operatorname*, \align* etc.

  if (st.bare && !isKnownCommand(name)) return '\\' + name;

  return applyCommand(st, name);
}

function applyCommand(st: State, name: string): string {
  // --- environments -------------------------------------------------
  if (name === 'begin') return parseEnvironment(st);
  if (name === 'end') { readRawGroup(st); return ''; }

  // --- delimiters ---------------------------------------------------
  if (DELIM_COMMANDS.has(name)) return parseDelimiter(st);

  // --- discarded ----------------------------------------------------
  if (IGNORED.has(name)) return '';
  if (DROP_ONE_ARG.has(name)) { parseArg(st); return name === 'hspace' || name === 'vspace' ? ' ' : ''; }

  // --- two-argument commands ----------------------------------------
  if (TWO_ARG.has(name)) {
    const a = parseArg(st);
    const b = parseArg(st);
    switch (name) {
      case 'frac': case 'dfrac': case 'tfrac': case 'cfrac':
        return fraction(a, b);
      case 'binom': case 'dbinom': case 'tbinom':
        return `C(${a}, ${b})`;
      case 'color': case 'textcolor':
        return b; // first arg is the colour name
      case 'stackrel': case 'overset':
        return `${b}${script('^', a)}`;
      case 'underset':
        return `${b}${script('_', a)}`;
      default:
        return `${a} ${b}`;
    }
  }

  // --- roots ---------------------------------------------------------
  if (name === 'sqrt' || name === 'root') {
    const index = readOptional(st);
    const inner = parseArg(st);
    const radical = index ? `${script('^', index)}√` : '√';
    return isAtomic(inner) ? `${radical}${inner}` : `${radical}(${inner})`;
  }

  // --- accents -------------------------------------------------------
  if (ACCENTS[name] !== undefined) return accent(parseArg(st), ACCENTS[name]);

  if (name === 'not') {
    const inner = parseArg(st);
    return inner ? inner + '\u0338' : '¬';
  }

  // --- blackboard bold ------------------------------------------------
  if (name === 'mathbb') {
    const inner = parseArg(st);
    if (inner.length === 1 && BLACKBOARD[inner]) return BLACKBOARD[inner];
    return inner;
  }

  // --- one-argument passthroughs ---------------------------------------
  if (PASSTHROUGH_ONE_ARG.has(name)) return parseArg(st);

  if (name === 'pmod') return ` (mod ${parseArg(st)})`;

  // --- plain symbols ----------------------------------------------------
  if (GREEK[name] !== undefined) return GREEK[name];
  if (SYMBOLS[name] !== undefined) return SYMBOLS[name];
  // \bmod is the binary "mod" operator — LaTeX typesets it as "mod",
  // so returning the literal name would show students "bmod".
  if (name === 'bmod') return 'mod';
  if (FUNCTIONS.has(name)) return name;

  // --- unknown command ---------------------------------------------------
  // If it is followed by a group, assume it is a wrapper and keep the content.
  const save = st.i;
  skipSpaces(st);
  if (st.s[st.i] === '{') { st.i = save; return parseArg(st); }
  st.i = save;
  return name;
}

function parseDelimiter(st: State): string {
  skipSpaces(st);
  const c = st.s[st.i];
  if (c === undefined) return '';
  if (c === '.') { st.i++; return ''; }          // \left. => invisible
  if (c === '\\') return parseCommand(st);        // \left\{ , \left\langle
  st.i++;
  return c;
}

function parseEnvironment(st: State): string {
  const raw = readRawGroup(st);
  const env = (raw || '').replace(/\*$/, '').trim();

  // array / tabular carry a column spec we don't need
  if (env === 'array' || env === 'tabular' || env === 'subarray') readRawGroup(st);

  const body = parseSequence(st, { env });
  return formatEnvironment(env, body);
}

function formatEnvironment(env: string, body: string): string {
  const rows = body
    .split(ROW)
    .map(r => r.split(CELL).map(cell => cell.trim()))
    .filter(cells => cells.some(cell => cell.length > 0));

  const alignLike = /^(align|aligned|alignat|split|gather|gathered|equation|multline|eqnarray|flalign)$/.test(env);
  const caseLike = env === 'cases' || env === 'dcases';
  const sep = alignLike ? ' ' : caseLike ? ',  ' : '  ';

  const lines = rows.map(cells => cells.filter(Boolean).join(sep).trim());

  if (lines.length === 0) return '';
  if (lines.length === 1) return lines[0];
  return lines.join('\n');
}

/* ------------------------------------------------------------------ *
 * Rendering helpers
 * ------------------------------------------------------------------ */

/** A short, operator-free token that doesn't need wrapping parentheses. */
function isAtomic(s: string): boolean {
  return /^[\w\u00B0-\u03FF\u2070-\u209F]{1,2}$/.test(s);
}

function fraction(num: string, den: string): string {
  const n = num || '?';
  const d = den || '?';
  // The denominator needs parentheses more eagerly than the numerator:
  // "1/2a" would be read as (1/2)*a, so only a bare token stays unwrapped.
  const denAtomic = /^[\w\u00B0-\u03FF\u2070-\u209F]$/.test(d) || /^\d+$/.test(d);
  const left = isAtomic(n) ? n : `(${n})`;
  const right = denAtomic ? d : `(${d})`;
  return `${left}/${right}`;
}

function accent(inner: string, mark: string): string {
  if (!inner) return '';
  const chars = Array.from(inner);
  if (chars.length === 1) return inner + mark;
  if (/^[A-Za-z0-9]+$/.test(inner)) return inner + mark; // e.g. \vec{AB}
  return `(${inner})${mark}`;
}

function script(kind: '^' | '_', inner: string): string {
  if (!inner) return '';
  const table = kind === '^' ? SUPERSCRIPT : SUBSCRIPT;
  const chars = Array.from(inner);

  let mapped = '';
  let ok = true;
  for (const ch of chars) {
    const m = table[ch];
    if (m === undefined) { ok = false; break; }
    mapped += m;
  }
  if (ok) return mapped;

  // Fallback: always parenthesize, even single chars. Unicode simply has no
  // subscript glyph for letters like y or z ("F_y" -> "F_(y)"). Emitting a
  // bare "_y" would let downstream Markdown read it as an emphasis marker
  // and garble the line — which is exactly the bug in the screenshots.
  return `${kind}(${inner})`;
}

/* ------------------------------------------------------------------ *
 * Entry points
 * ------------------------------------------------------------------ */

function finalize(s: string): string {
  return s.split(ROW).join('\n').split(CELL).join('  ');
}

/** Convert a fragment of LaTeX source (no delimiters) to plain text. */
function convertFragment(tex: string, bare = false): string {
  const st: State = { s: tex, i: 0, bare, depth: 0 };
  return finalize(parseSequence(st));
}

/** Math mode: everything is interpreted. */
function convertMath(tex: string): string {
  return convertFragment(tex, false)
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/([([{])\s+/g, '$1')
    .replace(/\s+([)\]}])/g, '$1')
    .trim();
}

/** Prose mode: only known `\commands` are touched. */
function convertProse(text: string): string {
  if (text.indexOf('\\') === -1) return text;
  return convertFragment(text, true);
}

function indentBlock(s: string, indent: string): string {
  return s.split('\n').map(line => indent + line).join('\n');
}

/**
 * Heuristic: is the text between two `$` signs actually math, or is it
 * currency / prose? LLMs emit both.
 */
export function looksLikeMath(body: string): boolean {
  // LLMs commonly pad inline delimiters (`$ x^2 $`). Ignore that padding
  // for classification; passing the original body to KaTeX is safe, while
  // native convertMath trims it during conversion. Trimming here still leaves
  // currency prose such as `$5 and $10` unclassified as math.
  const candidate = body.trim();
  if (!candidate || candidate.length > 400) return false;
  if (/\n\s*\n/.test(candidate)) return false;    // spans a blank line
  // Prose guard: 4+ consecutive words of 3+ letters is a sentence, not math —
  // even when it contains `*`, `=` or `-`. Without this, prose swallowed by a
  // phantom `$...$` span (markdown emphasis etc.) passes the operator test
  // below and gets typeset as math, whose collapsed spaces merge the words.
  if (/\b[A-Za-z]{3,}(?:\s+[A-Za-z]{3,}){3,}\b/.test(candidate)) return false;
  return /[\\^{}_]|[^\x00-\x7F]|[+\-*/=<>]|\b(sin|cos|tan|cot|sec|csc|log|ln|lg|exp|lim|max|min|sup|inf|arg|det|dim|gcd|lcm|sum|prod|int)\b/i.test(candidate)
    || /^[a-zA-Z]$/.test(candidate)
    || /^\d[\d.,]*$/.test(candidate)
    // Function application like `h(B)`, `f(x)`, `AB(c)`: a short identifier
    // directly applied to an argument. Models write these inside `\(...\)`,
    // which we convert to `$h(B)$`; without this branch the converted span
    // keeps its dollar signs as literal text in the chat.
    || /^[A-Za-z]{1,2}\s*\([^()\n]{0,80}\)$/.test(candidate)
    // Primed single letters (`y'`, `y''`) from `\(...\)` conversion.
    || /^[A-Za-z]'{1,3}$/.test(candidate)
    // Short comma-separated identifier/number lists (`A, B, c`, `p, q, r`).
    || /^\w{1,2}(?:\s*,\s*\w{1,2})+$/.test(candidate);
}

export interface RenderLatexOptions {
  /** Also convert stray `\commands` found outside math delimiters. Default true. */
  processBareCommands?: boolean;
  /** Indent applied to display-math blocks. Default two spaces. */
  displayIndent?: string;
  /** Put display math on its own lines. Default true. */
  blockDisplayMath?: boolean;
  /**
   * Web mode: leave delimited math verbatim so the KaTeX pipeline can typeset
   * it, while still converting stray LaTeX commands in prose (the safety net
   * for models that drop a `\frac{a}{b}` outside any delimiter). Default
   * false — native wants everything converted to Unicode.
   */
  preserveDelimited?: boolean;
}

/**
 * Convert every LaTeX math expression inside `text` into readable Unicode.
 * Text outside math is preserved as-is (apart from stray commands, which are
 * cleaned up unless `processBareCommands` is false).
 */
export function renderLatex(text: string, options: RenderLatexOptions = {}): string {
  if (!text) return text;

  const {
    processBareCommands = true,
    displayIndent = '  ',
    blockDisplayMath = true,
    preserveDelimited = false,
  } = options;

  let out = '';
  let plainStart = 0;
  let i = 0;

  const flushPlain = (end: number) => {
    const seg = text.slice(plainStart, end);
    if (!seg) return;
    out += processBareCommands ? convertProse(seg) : seg;
  };

  const emitDisplay = (body: string) => {
    const converted = convertMath(body);
    if (!converted) return;
    out += blockDisplayMath
      ? `\n${indentBlock(converted, displayIndent)}\n`
      : converted;
  };

  /** Preserve mode: emit the delimited region verbatim for KaTeX. */
  const emitDelimited = (raw: string, convert: () => void) => {
    if (preserveDelimited) {
      out += raw;
      return;
    }
    convert();
  };

  // Brace depth at every index (unescaped { / } only). A $ opener inside
  // a command argument (e.g. \sqrt{$F_x$}) must NOT split the command —
  // the whole \command{...} stays one plain segment so parseArg (bare=false)
  // strips the dollars itself. Without this, \sqrt{$B$} splits into three
  // emits and the arg parses as empty -> "√()B}".
  const depthAt = new Array<number>(text.length + 1).fill(0);
  {
    let d = 0;
    for (let k = 0; k < text.length; k++) {
      depthAt[k] = d;
      if (text[k] === '\\') { k++; continue; }
      if (text[k] === '{') d++;
      else if (text[k] === '}' && d > 0) d--;
    }
    depthAt[text.length] = d;
  }

  while (i < text.length) {
    // --- \[ ... \] ---------------------------------------------------
    if (text.startsWith('\\[', i)) {
      const end = text.indexOf('\\]', i + 2);
      if (end !== -1) {
        flushPlain(i);
        emitDelimited(text.slice(i, end + 2), () => emitDisplay(text.slice(i + 2, end)));
        i = end + 2;
        plainStart = i;
        continue;
      }
    }

    // --- \( ... \) ---------------------------------------------------
    if (text.startsWith('\\(', i)) {
      const end = text.indexOf('\\)', i + 2);
      if (end !== -1) {
        flushPlain(i);
        emitDelimited(text.slice(i, end + 2), () =>
          out += convertMath(text.slice(i + 2, end)),
        );
        i = end + 2;
        plainStart = i;
        continue;
      }
    }

    // --- \begin{env} ... \end{env} ------------------------------------
    if (text.startsWith('\\begin{', i)) {
      const close = text.indexOf('}', i + 7);
      if (close !== -1) {
        const env = text.slice(i + 7, close);
        const endTag = `\\end{${env}}`;
        const end = text.indexOf(endTag, close);
        if (end !== -1) {
          flushPlain(i);
          emitDelimited(text.slice(i, end + endTag.length), () =>
            emitDisplay(text.slice(i, end + endTag.length)),
          );
          i = end + endTag.length;
          plainStart = i;
          continue;
        }
      }
    }

    // --- $$ ... $$ ----------------------------------------------------
    // Only at brace depth 0 (see depthAt above): never split a command arg.
    if (text.startsWith('$$', i) && depthAt[i] === 0) {
      let end = -1;
      for (let j = i + 2; j < text.length - 1; j++) {
        if (text[j] === '\\') { j++; continue; }
        if (text.startsWith('$$', j) && depthAt[j] === 0) { end = j; break; }
      }
      if (end !== -1) {
        flushPlain(i);
        emitDelimited(text.slice(i, end + 2), () => emitDisplay(text.slice(i + 2, end)));
        i = end + 2;
        plainStart = i;
        continue;
      }
    }

    // --- $ ... $ -------------------------------------------------------
    // Only at brace depth 0 (see depthAt above): never split a command arg.
    if (text[i] === '$' && depthAt[i] === 0) {
      let end = -1;
      for (let j = i + 1; j < text.length; j++) {
        if (text[j] === '\\') { j++; continue; }
        if (text[j] === '\n') break; // inline math never spans lines
        if (text[j] === '$' && depthAt[j] === 0) { end = j; break; }
      }
      if (end !== -1) {
        const body = text.slice(i + 1, end);
        if (looksLikeMath(body)) {
          flushPlain(i);
          emitDelimited(text.slice(i, end + 1), () => out += convertMath(body));
          i = end + 1;
          plainStart = i;
          continue;
        }
        // Rejected span (currency/prose): advance past BOTH delimiters
        // without flushing, so the span stays inside the plain segment.
        // Advancing past the opener only would leave the closing `$` to be
        // reinterpreted as a phantom opener pairing with a distant `$` and
        // swallowing the prose between them as one giant math span.
        i = end + 1;
        continue;
      }
      i++;
      continue;
    }

    // --- skip over escaped characters so they don't confuse the scanner --
    if (text[i] === '\\') { i += 2; continue; }

    i++;
  }

  flushPlain(text.length);

  return out
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+/, '')
    .replace(/\n+$/, '');
}

export default renderLatex;

/* ------------------------------------------------------------------ *
 * Smoke test — run with:  npx ts-node renderLatex.ts
 * ------------------------------------------------------------------ */

const SAMPLES: string[] = [
  'The area is \\( \\pi r^2 \\) square units.',
  'Solve \\[ x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a} \\]',
  'Half of it, $\\frac{1}{2}x$, plus 3.',
  'Let $f: \\mathbb{R}^n \\to \\mathbb{R}$ be convex.',
  'Loss: $$\\mathcal{L} = -\\frac{1}{N}\\sum_{i=1}^{N} y_i \\log(\\hat{y}_i)$$',
  'Gradient \\(\\nabla_\\theta J(\\theta)\\) with \\(\\theta \\in \\mathbb{R}^d\\).',
  '\\begin{cases} 1 & x > 0 \\\\ 0 & x \\leq 0 \\end{cases}',
  '\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}',
  '\\begin{align} y &= mx + b \\\\ &= 2x + 1 \\end{align}',
  'Note \\(\\left( \\frac{x+1}{y-1} \\right)^{n+1}\\) and \\(\\sqrt[3]{27} = 3\\).',
  'Temperature was $-40^\\circ$ and cost $25 for two items.',
  'Inline text with \\textbf{bold} and \\alpha outside math.',
  'Bound: \\( \\lim_{n \\to \\infty} \\frac{1}{n} = 0 \\)',
  'A variable named my_value should stay untouched.',
];

declare const require: any;
declare const module: any;

if (typeof require !== 'undefined' && typeof module !== 'undefined' && require.main === module) {
  for (const sample of SAMPLES) {
    // eslint-disable-next-line no-console
    console.log('IN :', sample);
    // eslint-disable-next-line no-console
    console.log('OUT:', renderLatex(sample));
    // eslint-disable-next-line no-console
    console.log('---');
  }
}
