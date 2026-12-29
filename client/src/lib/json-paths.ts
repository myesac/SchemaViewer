// ----------------------------------------------------------------------------------
//  Name:    json-paths.ts
//  Author:  Mark Casey
//
//  Purpose: JSON Pointer helpers and mapping between paths and text positions.
//
//  Exported API:
//   • Range                        → interface
//   • decodePointer()              → function
//   • encodePointer                → constant
//   • walk()                       → function
//   • findKey()                    → function
//   • nodeRange()                  → function
//   • schemaPathRange()            → function
//   • pathAt()                     → function
//   • keywordAt()                  → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { getLocation, type Node } from 'jsonc-parser';
import { getKeyword, kindFor, MAP_KINDS } from './keywords';
import type { Draft } from './drafts';

export interface Range { offset: number; length: number }

//
// Split a JSON Pointer (optionally a URI fragment starting with #) into segments.
//
export function decodePointer(p: string | undefined): string[] {

  if (!p || p === '#' || p === '/') {

    return [];

  }

  let s = p.startsWith('#') ? p.slice(1) : p;

  try {

    s = decodeURIComponent(s);

  } catch { /* keep raw */ }

  return s.split('/').slice(1).map((x) => x.replace(/~1/g, '/').replace(/~0/g, '~'));

}

export const encodePointer = (segs: (string | number)[]) =>
  segs.length ? '/' + segs.map((s) => String(s).replace(/~/g, '~0').replace(/\//g, '~1')).join('/') : '';

function child(n: Node, seg: string): Node | undefined {

  if (n.type === 'object') {

    return n.children?.find((c) => c.children?.[0]?.value === seg)?.children?.[1];

  }

  if (n.type === 'array') {

    return n.children?.[Number(seg)];

  }

  return undefined;

}

//
// Walk as far as possible; returns the deepest node reached and whether the full path matched.
//
export function walk(tree: Node | undefined, segs: string[]): { node?: Node; complete: boolean } {

  let n = tree;

  for (const s of segs) {

    const next = n && child(n, s);

    if (!next) {

      return { node: n, complete: false };

    }

    n = next;

  }

  return { node: n, complete: true };

}

//
// The property key node of `key` inside the object at `segs`.
//
export function findKey(tree: Node | undefined, segs: string[], key: string): Node | undefined {

  const { node, complete } = walk(tree, segs);

  if (!complete || node?.type !== 'object') {

    return undefined;

  }

  return node.children?.find((c) => c.children?.[0]?.value === key)?.children?.[0];

}

//
// A tidy highlight range: containers only underline their first character.
//
export function nodeRange(n: Node | undefined): Range {

  if (!n) {

    return { offset: 0, length: 1 };

  }

  if (n.type === 'object' || n.type === 'array') {

    return { offset: n.offset, length: 1 };

  }

  return { offset: n.offset, length: Math.max(1, n.length) };

}

//
// Range for a keyword at a schema path, e.g. "#/properties/a/type": highlights the "type" key and value.
//
export function schemaPathRange(tree: Node | undefined, schemaPath: string): Range {

  const segs = decodePointer(schemaPath);

  if (!segs.length) {

    return nodeRange(tree);

  }

  const parentSegs = segs.slice(0, -1);
  const key = findKey(tree, parentSegs, segs[segs.length - 1]);

  if (key?.parent) {

    return { offset: key.parent.offset, length: key.parent.length };

  }

  return nodeRange(walk(tree, segs).node);

}

//
// Pointer for the node at an offset in the text, for the breadcrumb.
//
export function pathAt(text: string, offset: number): (string | number)[] {

  try {

    return getLocation(text, offset).path;

  } catch {

    return [];

  }

}

//
// Which schema keyword the cursor is on (skipping user-named keys inside properties etc.).
//
export function keywordAt(text: string, offset: number, draft: Draft): string | undefined {

  const path = pathAt(text, offset);
  let found: string | undefined;
  let skipNext = false;

  for (const seg of path) {

    if (typeof seg !== 'string') {

      skipNext = false; continue;

    }

    if (skipNext) {

      skipNext = false; continue;

    }

    const kw = getKeyword(seg);

    if (!kw) {

      found = undefined; continue;

    }

    found = seg;

    if (MAP_KINDS.includes(kindFor(kw, draft))) {

      skipNext = true;

    }

  }

  return found;

}
