// ----------------------------------------------------------------------------------
//  Name:    use-schema.ts
//  Author:  Mark Casey
//
//  Purpose: What follows from the schema's text: its value, structure and references.
//
//  Exported API:
//   • Schema                       → type
//   • useSchema()                  → Schema
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useMemo, useRef } from 'react';
import type { Draft } from '../lib/drafts';
import { baseUriFor, usageCounts } from '../lib/refs';
import { buildTree, indexTree } from '../lib/schema-model';
import { isEmptySchema } from '../lib/session';
import { parseJson } from '../lib/validator';

// ── Types ──────────────────────────────────────────────────
export type Schema = ReturnType<typeof useSchema>;

// ── Hook ───────────────────────────────────────────────────
export function useSchema(text: string, draft: Draft, path: string | undefined) {

  const parsed = useMemo(() => parseJson(text), [text]);
  const syntaxOk = parsed.errors.length === 0;

  // The design view keeps showing the last valid structure while the text has syntax errors.
  const lastGood = useRef<unknown>(parsed.value);

  if (syntaxOk) {

    lastGood.current = parsed.value;

  }

  const value = lastGood.current;
  const tree = useMemo(() => buildTree(value, draft), [value, draft]);
  const index = useMemo(() => indexTree(tree), [tree]);
  const usages = useMemo(() => usageCounts(value), [value]);
  const none = syntaxOk && isEmptySchema(parsed.value);

  return {
    parsed: parsed.value,                     // the text as it is now, possibly incomplete
    value, tree, index, usages, syntaxOk,
    none,                                     // no schema has been chosen yet
    usable: syntaxOk && !none,
    baseUri: baseUriFor(value, path),
  };

}
