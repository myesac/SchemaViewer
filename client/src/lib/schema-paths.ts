// ----------------------------------------------------------------------------------
//  Name:    schema-paths.ts
//  Author:  Mark Casey
//
//  Purpose: Finding places in a schema value: anchors, and JSON Pointer segments
//           turned into typed paths.
//
//  Exported API:
//   • findAnchorPath()              → Seg[] | undefined
//   • typedPath()                   → Seg[]
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { isObj, type Seg } from './schema-model';

// ── Anchors ────────────────────────────────────────────────
//
// Path of the subschema declaring an anchor ($anchor, $dynamicAnchor or a "#name" $id).
//
export function findAnchorPath(v: unknown, name: string, path: Seg[] = []): Seg[] | undefined {

  if (Array.isArray(v)) {

    for (let i = 0; i < v.length; i++) {

      const r = findAnchorPath(v[i], name, [...path, i]);

      if (r) {

        return r;

      }

    }

    return undefined;

  }

  if (!isObj(v)) {

    return undefined;

  }

  if (v.$anchor === name || v.$dynamicAnchor === name || v.$id === `#${name}`) {

    return path;

  }

  for (const [k, x] of Object.entries(v)) {

    if (k === 'enum' || k === 'const') {

      continue;

    }

    const r = findAnchorPath(x, name, [...path, k]);

    if (r) {

      return r;

    }

  }

  return undefined;

}

// ── Pointers ───────────────────────────────────────────────
//
// Converts pointer segments to a typed path (numbers for array indices), following the actual value.
//
export function typedPath(value: unknown, segs: string[]): Seg[] {

  const out: Seg[] = [];
  let v = value;

  for (const s of segs) {

    if (Array.isArray(v)) {

      out.push(Number(s)); v = v[Number(s)];

    } else {

      out.push(s); v = isObj(v) ? v[s] : undefined;

    }

  }

  return out;

}
