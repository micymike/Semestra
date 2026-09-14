/**
 * Convert LaTeX math expressions to readable plain text for React Native display.
 * Handles inline math \( ... \) and display math \[ ... \].
 */

const GREEK_MAP: Record<string, string> = {
  alpha: '\u03B1', beta: '\u03B2', gamma: '\u03B3', delta: '\u03B4',
  epsilon: '\u03B5', varepsilon: '\u03B5', zeta: '\u03B6', eta: '\u03B7',
  theta: '\u03B8', vartheta: '\u03D1', iota: '\u03B9', kappa: '\u03BA',
  lambda: '\u03BB', mu: '\u03BC', nu: '\u03BD', xi: '\u03BE',
  pi: '\u03C0', varpi: '\u03D6', rho: '\u03C1', varrho: '\u03F1',
  sigma: '\u03C3', varsigma: '\u03C2', tau: '\u03C4', upsilon: '\u03C5',
  phi: '\u03C6', varphi: '\u03D5', chi: '\u03C7', psi: '\u03C8',
  omega: '\u03C9',
  Gamma: '\u0393', Delta: '\u0394', Theta: '\u0398', Lambda: '\u039B',
  Xi: '\u039E', Pi: '\u03A0', Sigma: '\u03A3', Upsilon: '\u03A5',
  Phi: '\u03A6', Psi: '\u03A8', Omega: '\u03A9',
};

const SYMBOL_MAP: Record<string, string> = {
  in: '\u2208', notin: '\u2209', subset: '\u2282', supset: '\u2283',
 subseteq: '\u2286', supseteq: '\u2287', cup: '\u222A', cap: '\u2229',
  emptyset: '\u2205', forall: '\u2200', exists: '\u2203', nexists: '\u2204',
  neg: '\u00AC', land: '\u2227', lor: '\u2228', implies: '\u21D2',
  iff: '\u21D4', mapsto: '\u21A6', to: '\u2192',
  leftarrow: '\u2190', rightarrow: '\u2192', Leftrightarrow: '\u21D4',
  leq: '\u2264', geq: '\u2265', neq: '\u2260', approx: '\u2248',
  sim: '\u223C', equiv: '\u2261', propto: '\u221D',
  pm: '\u00B1', mp: '\u2213', cdot: '\u00B7', times: '\u00D7',
  div: '\u00F7', ast: '\u2217', star: '\u2605',
  partial: '\u2202', nabla: '\u2207', infty: '\u221E',
  sqrt: '\u221A', sum: '\u2211', prod: '\u220F', int: '\u222B',
  oint: '\u222E', coprod: '\u2210',
  alpha: '\u03B1', beta: '\u03B2',
  log: 'log', ln: 'ln', exp: 'exp', sin: 'sin', cos: 'cos', tan: 'tan',
  lim: 'lim', max: 'max', min: 'min', sup: 'sup', inf: 'inf',
  deg: 'deg', det: 'det',
  comma: ',', colon: ':', semicolon: ';',
 quad: '  ', qquad: '    ',
  text: '',mathrm: '', mathbf: '', mathit: '', mathsf: '',
};

const OPERATOR_MAP: Record<string, string> = {
  frac: '/',
};

function convertSingleCommand(cmd: string, args: string[]): string {
  switch (cmd) {
    case 'frac':
    case 'dfrac':
    case 'tfrac': {
      const num = args[0] || '';
      const den = args[1] || '';
      if (num.length === 1 && den.length === 1) return `${num}/${den}`;
      return `(${num})/(${den})`;
    }
    case 'sqrt': {
      const inner = args[0] || '';
      return `\u221A(${inner})`;
    }
    case 'overline':
    case 'underline':
    case 'bar': {
      const inner = args[0] || '';
      return `\u0305${inner}`;
    }
    case 'hat':
    case 'widehat': {
      const inner = args[0] || '';
      return `${inner}\u0302`;
    }
    case 'vec': {
      const inner = args[0] || '';
      return `${inner}\u20D7`;
    }
    case 'dot': {
      const inner = args[0] || '';
      return `${inner}\u0307`;
    }
    case 'ddot': {
      const inner = args[0] || '';
      return `${inner}\u0308`;
    }
    case 'tilde':
    case 'widetilde': {
      const inner = args[0] || '';
      return `${inner}\u0303`;
    }
    case 'mathbb': {
      const inner = args[0] || '';
      const bbMap: Record<string, string> = {
        R: '\u211D', C: '\u2102', Z: '\u2124', N: '\u2115', Q: '\u211A',
        P: '\u2119', H: '\u210D', B: '\u1D539',
      };
      return bbMap[inner] || `\u{1D53B}${inner}`;
    }
    case 'mathcal':
    case 'mathscr': {
      return args[0] || '';
    }
    case 'operatorname': {
      return args[0] || '';
    }
    case 'left':
    case 'right': {
      return args[0] || '';
    }
    case 'begin':
    case 'end': {
      return '';
    }
    case 'color': {
      return args[1] || args[0] || '';
    }
    case 'bm':
    case 'boldsymbol': {
      return args[0] || '';
    }
    case 'not': {
      const inner = args[0] || '';
      return `${inner}\u0338`;
    }
    case 'limits': {
      return '';
    }
    case 'nonumber':
    case 'notag':
    case 'label':
    case 'tag': {
      return '';
    }
    default: {
      if (GREEK_MAP[cmd]) return GREEK_MAP[cmd];
      if (SYMBOL_MAP[cmd]) return SYMBOL_MAP[cmd];
      return `${cmd}(${args.join(', ')})`;
    }
  }
}

function parseArgs(tex: string, start: number): { args: string[]; pos: number } {
  const args: string[] = [];
  let pos = start;

  for (let i = 0; i < 3; i++) {
    if (pos >= tex.length) break;

    // Skip whitespace
    while (pos < tex.length && tex[pos] === ' ') pos++;

    if (tex[pos] === '{') {
      // Brace-delimited arg
      let depth = 1;
      const argStart = pos + 1;
      pos++;
      while (pos < tex.length && depth > 0) {
        if (tex[pos] === '{') depth++;
        if (tex[pos] === '}') depth--;
        pos++;
      }
      args.push(tex.substring(argStart, pos - 1));
    } else if (tex[pos] === '\\') {
      // Single escaped char or command = one arg
      const cmdStart = pos;
      pos++;
      if (pos < tex.length && /[a-zA-Z]/.test(tex[pos])) {
        while (pos < tex.length && /[a-zA-Z]/.test(tex[pos])) pos++;
        const cmd = tex.substring(cmdStart + 1, pos);
        if (GREEK_MAP[cmd] || SYMBOL_MAP[cmd] || ['frac', 'sqrt', 'bar', 'hat', 'vec', 'dot', 'ddot', 'tilde', 'overline', 'underline', 'mathbb', 'mathcal'].includes(cmd)) {
          break; // This is a standalone command, not an arg
        }
      }
      args.push(tex.substring(cmdStart, pos));
    } else {
      // Single char arg
      args.push(tex[pos]);
      pos++;
    }
  }

  return { args, pos };
}

function processLatexCommands(tex: string): string {
  let result = '';
  let i = 0;

  while (i < tex.length) {
    if (tex[i] === '\\') {
      const cmdStart = i + 1;
      i++;

      if (i >= tex.length) { result += '\\'; break; }

      // Escaped character
      if (!/[a-zA-Z]/.test(tex[i])) {
        const ch = tex[i];
        if (ch === '{' || ch === '}' || ch === ' ') {
          result += ch;
        } else {
          result += ch;
        }
        i++;
        continue;
      }

      // Command name
      while (i < tex.length && /[a-zA-Z]/.test(tex[i])) i++;
      const cmd = tex.substring(cmdStart, i);

      // Skip whitespace after command
      while (i < tex.length && tex[i] === ' ') i++;

      // Commands that take arguments
      const argCmds = ['frac', 'dfrac', 'tfrac', 'sqrt', 'overline', 'underline',
        'bar', 'hat', 'widehat', 'vec', 'dot', 'ddot', 'tilde', 'widetilde',
        'mathbb', 'mathcal', 'mathscr', 'operatorname', 'color', 'bm', 'boldsymbol'];
      const singleArgCmds = ['sqrt', 'overline', 'underline', 'bar', 'hat', 'widehat',
        'vec', 'dot', 'ddot', 'tilde', 'widetilde', 'mathbb', 'mathcal', 'mathscr',
        'bm', 'boldsymbol', 'not'];

      if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') {
        const { args, pos } = parseArgs(tex, i);
        i = pos;
        const num = args[0] || '?';
        const den = args[1] || '?';
        result += `(${num})/(${den})`;
      } else if (singleArgCmds.includes(cmd)) {
        const { args, pos } = parseArgs(tex, i);
        i = pos;
        result += convertSingleCommand(cmd, args);
      } else if (cmd === 'left' || cmd === 'right') {
        if (i < tex.length) {
          result += tex[i];
          i++;
        }
      } else if (cmd === 'begin' || cmd === 'end') {
        // Skip {environment}
        while (i < tex.length && tex[i] !== '}') i++;
        if (i < tex.length) i++; // skip }
      } else if (cmd === 'mathbb') {
        const { args, pos } = parseArgs(tex, i);
        i = pos;
        result += convertSingleCommand('mathbb', args);
      } else if (GREEK_MAP[cmd]) {
        result += GREEK_MAP[cmd];
      } else if (SYMBOL_MAP[cmd] !== undefined) {
        result += SYMBOL_MAP[cmd];
      } else if (cmd === 'quad' || cmd === 'qquad') {
        result += SYMBOL_MAP[cmd] || '  ';
      } else if (cmd === 'text' || cmd === 'mathrm') {
        const { args, pos } = parseArgs(tex, i);
        i = pos;
        result += args[0] || '';
      } else if (cmd === 'limits') {
        // Skip
      } else {
        result += cmd;
      }
    } else if (tex[i] === '^') {
      i++;
      if (i < tex.length) {
        if (tex[i] === '{') {
          let depth = 1;
          const supStart = i + 1;
          i++;
          while (i < tex.length && depth > 0) {
            if (tex[i] === '{') depth++;
            if (tex[i] === '}') depth--;
            i++;
          }
          const sup = tex.substring(supStart, i - 1);
          const supChars = sup.split('');
          result += supChars.map(c => {
            const supMap: Record<string, string> = {
              '0': '\u2070', '1': '\u00B9', '2': '\u00B2', '3': '\u00B3',
              '4': '\u2074', '5': '\u2075', '6': '\u2076', '7': '\u2077',
              '8': '\u2078', '9': '\u2079', 'n': '\u207F', 'i': '\u2071',
              '+': '\u207A', '-': '\u207B', '=': '\u207C', '(': '\u207D',
              ')': '\u207E',
            };
            return supMap[c] || c;
          }).join('');
        } else {
          const c = tex[i];
          const supMap: Record<string, string> = {
            '0': '\u2070', '1': '\u00B9', '2': '\u00B2', '3': '\u00B3',
            '4': '\u2074', '5': '\u2075', '6': '\u2076', '7': '\u2077',
            '8': '\u2078', '9': '\u2079', 'n': '\u207F', 'i': '\u2071',
            '+': '\u207A', '-': '\u207B', '=': '\u207C', '(': '\u207D',
            ')': '\u207E',
          };
          result += supMap[c] || `^${c}`;
          i++;
        }
      }
    } else if (tex[i] === '_') {
      i++;
      if (i < tex.length) {
        if (tex[i] === '{') {
          let depth = 1;
          const subStart = i + 1;
          i++;
          while (i < tex.length && depth > 0) {
            if (tex[i] === '{') depth++;
            if (tex[i] === '}') depth--;
            i++;
          }
          const sub = tex.substring(subStart, i - 1);
          const subChars = sub.split('');
          result += subChars.map(c => {
            const subMap: Record<string, string> = {
              '0': '\u2080', '1': '\u2081', '2': '\u2082', '3': '\u2083',
              '4': '\u2084', '5': '\u2085', '6': '\u2086', '7': '\u2087',
              '8': '\u2088', '9': '\u2089', 'n': '\u2099', 'i': '\u2086',
              '+': '\u208A', '-': '\u208B', '=': '\u208C', '(': '\u208D',
              ')': '\u208E',
            };
            return subMap[c] || c;
          }).join('');
        } else {
          const c = tex[i];
          const subMap: Record<string, string> = {
            '0': '\u2080', '1': '\u2081', '2': '\u2082', '3': '\u2083',
            '4': '\u2084', '5': '\u2085', '6': '\u2086', '7': '\u2087',
            '8': '\u2088', '9': '\u2089', 'n': '\u2099', 'i': '\u2086',
            '+': '\u208A', '-': '\u208B', '=': '\u208C', '(': '\u208D',
            ')': '\u208E',
          };
          result += subMap[c] || `_${c}`;
          i++;
        }
      }
    } else {
      result += tex[i];
      i++;
    }
  }

  return result;
}

/**
 * Convert LaTeX math expressions in text to readable Unicode.
 * Handles \( ... \) inline math and \[ ... \] display math.
 */
export function renderLatex(text: string): string {
  if (!text) return text;

  let result = text;

  // Replace display math \[ ... \]
  result = result.replace(/\\\[(.+?)\\\]/gs, (_, math) => {
    const converted = processLatexCommands(math.trim());
    return `\n  ${converted}  \n`;
  });

  // Replace inline math \( ... \)
  result = result.replace(/\\\((.+?)\\\)/g, (_, math) => {
    return processLatexCommands(math.trim());
  });

  // Clean up extra backslashes that might remain
  result = result.replace(/\\\\/g, '\\');

  return result;
}
