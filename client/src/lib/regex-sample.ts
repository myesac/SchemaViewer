// ----------------------------------------------------------------------------------
//  Name:    regex-sample.ts
//  Author:  Mark Casey
//
//  Purpose: Generates a string that matches a simple regular expression.
//
//  Exported API:
//   • sampleFromPattern()          → function
// ----------------------------------------------------------------------------------

export function sampleFromPattern(pattern: string): string | undefined {

  let i = 0;
  const src = pattern;
  const ESC: Record<string, string> = { d: '0', w: 'a', s: ' ', D: 'a', W: '-', S: 'a', n: '\n', t: '\t' };

  const parseAlt = (): string => {

    const first = parseSeq();

    while (src[i] === '|') {

      i++; parseSeq();

    }

    return first;

  };

  const parseSeq = (): string => {

    let out = '';

    while (i < src.length && src[i] !== '|' && src[i] !== ')') {

      let atom = parseAtom();
      atom = applyQuant(atom);
      out += atom;

    }

    return out;

  };

  const parseAtom = (): string => {

    const c = src[i++];

    if (c === '^' || c === '$') {

      return '';

    }

    if (c === '\\') {

      const e = src[i++];

      if (e === 'b' || e === 'B') {

        return '';

      }

      return ESC[e] ?? e;

    }

    if (c === '.') {

      return 'a';

    }

    if (c === '(') {

      if (src[i] === '?') {

        i++;

        if (src[i] === ':') {

          i++;

        } else {

          throw new Error('lookaround');

        }

      }

      const r = parseAlt();

      if (src[i] === ')') {

        i++;

      }

      return r;

    }

    if (c === '[') {

      const neg = src[i] === '^';

      if (neg) {

        i++;

      }

      const chars: string[] = [];

      while (i < src.length && src[i] !== ']') {

        let ch = src[i++];

        if (ch === '\\') {

          ch = ESC[src[i]] ?? src[i], i++;

        }

        if (src[i] === '-' && src[i + 1] !== ']') {

          i++; let to = src[i++];

          if (to === '\\') {

            to = src[i++];

          }

          void to;

        }

        chars.push(ch);

      }

      i++;

      if (neg) {

        for (const cand of 'aA0_ -') {

          if (!chars.includes(cand)) {

            return cand;

          }

        }

        return 'z';

      }

      return chars[0] ?? 'a';

    }

    return c;

  };

  const applyQuant = (atom: string): string => {

    const q = src[i];

    if (q === '*' || q === '?') {

      i++;

      if (src[i] === '?') {

        i++;

      }

      return '';

    }

    if (q === '+') {

      i++;

      if (src[i] === '?') {

        i++;

      }

      return atom;

    }

    if (q === '{') {

      const m = /^\{(\d+)(,(\d*))?\}/.exec(src.slice(i));

      if (m) {

        i += m[0].length; return atom.repeat(Number(m[1]));

      }

    }

    return atom;

  };

  try {

    const out = parseAlt();
    return new RegExp(pattern, 'u').test(out) ? out : undefined;

  } catch {

    return undefined;

  }

}
