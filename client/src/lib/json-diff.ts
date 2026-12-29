// ----------------------------------------------------------------------------------
//  Name:    json-diff.ts
//  Author:  Mark Casey
//
//  Purpose: Structural diff of two JSON values, reported by JSON path.
//
//  Exported API:
//   • Change                       → interface
//   • diffJson()                   → function
//   • short                        → constant
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { isObj, type Seg } from './schema-model';

export interface Change { path: Seg[]; kind: 'added' | 'removed' | 'changed'; before?: unknown; after?: unknown }

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function diffJson(a: unknown, b: unknown, path: Seg[] = [], out: Change[] = []): Change[] {

  if (same(a, b)) {

    return out;

  }

  if (isObj(a) && isObj(b)) {

    for (const k of Object.keys(a)) {

      if (!(k in b)) {

        out.push({ path: [...path, k], kind: 'removed', before: a[k] });

      }

    }

    for (const k of Object.keys(b)) {

      if (!(k in a)) {

        out.push({ path: [...path, k], kind: 'added', after: b[k] });

      } else {

        diffJson(a[k], b[k], [...path, k], out);

      }

    }

  } else if (Array.isArray(a) && Array.isArray(b)) {

    // Arrays of primitives (required, enum…) are compared as sets for a readable result.
    if ([...a, ...b].every((v) => typeof v !== 'object' || v === null)) {

      const as = a.map((v) => JSON.stringify(v)), bs = b.map((v) => JSON.stringify(v));
      const before = out.length;
      as.forEach((v, i) => !bs.includes(v) && out.push({ path: [...path, i], kind: 'removed', before: a[i] }));
      bs.forEach((v, i) => !as.includes(v) && out.push({ path: [...path, i], kind: 'added', after: b[i] }));

      // Same members, different order or duplicates.
      if (out.length === before) {

        out.push({ path, kind: 'changed', before: a, after: b });

      }

    } else {

      for (let i = 0; i < Math.max(a.length, b.length); i++) {

        if (i >= b.length) {

          out.push({ path: [...path, i], kind: 'removed', before: a[i] });

        } else if (i >= a.length) {

          out.push({ path: [...path, i], kind: 'added', after: b[i] });

        } else {

          diffJson(a[i], b[i], [...path, i], out);

        }

      }

    }

  } else {

    out.push({ path, kind: 'changed', before: a, after: b });

  }

  return out;

}

export const short = (v: unknown) => {

  const s = JSON.stringify(v);
  return s === undefined ? '' : s.length > 48 ? s.slice(0, 46) + '…' : s;

};
