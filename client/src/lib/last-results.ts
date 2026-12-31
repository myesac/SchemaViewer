// ----------------------------------------------------------------------------------
//  Name:    last-results.ts
//  Author:  Mark Casey
//
//  Purpose: Keeps the errors of the last check of several files in this browser, and tells what has
//           changed since. Only names, places and messages are kept, never the values in the data.
//
//  Exported API:
//   • ErrorRow                     → type
//   • LastResults, Since           → interfaces
//   • withResults()                → LastResults
//   • changesSince()               → Since | null
//   • loadResults(), saveResults(), forgetResults() → what is kept for a folder and a schema
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { idb } from './browser-db';
import { compareResults, type Changes, type ResultRow } from './compare-results';

// ── Types ──────────────────────────────────────────────────
export type ErrorRow = [entry: string, place: string, message: string];

export interface LastResults {
  files: Record<string, { at: number; schema: string; rows: ErrorRow[] }>;      // by path; schema: a mark of its text
}

export interface Since {
  from:          number;               // when; the earliest, if the files were not all checked together
  together:      boolean;
  files:         number;               // how many could be compared
  without:       string[];             // files that were not checked before
  schemaChanged: boolean;
  parts:         Changes;
}

// ── Comparing ──────────────────────────────────────────────
// A short mark that is different when the text is.
function markOf(text: string): string {

  let h = 5381;

  for (let i = 0; i < text.length; i++) {

    h = (h * 33 ^ text.charCodeAt(i)) >>> 0;

  }

  return `${text.length}-${h}`;

}

//
// The results to keep: those of this check, and the earlier ones of files that were not in it.
// @param now    - the errors by path, without the files that could not be read
// @param exists - whether a file is still in the folder
//
export function withResults(last: LastResults | null, now: Record<string, ErrorRow[]>, schemaText: string, at: number, exists: (path: string) => boolean): LastResults {

  const schema = markOf(schemaText);
  return { files: {
    ...Object.fromEntries(Object.entries(last?.files ?? {}).filter(([p]) => exists(p))),
    ...Object.fromEntries(Object.entries(now).map(([p, rows]) => [p, { at, schema, rows }])),
  } };

}

//
// @returns {Since | null} - null when none of the files was checked before
//
export function changesSince(last: LastResults | null, now: Record<string, ErrorRow[]>, schemaText: string): Since | null {

  const paths = Object.keys(now), known = paths.filter((p) => last && Object.hasOwn(last.files, p));

  if (!last || !known.length) {

    return null;

  }

  const rowsOf = (of: (path: string) => ErrorRow[]) => known.flatMap((file) => of(file).map(([entry, place, message]): ResultRow => ({ file, entry, place, message })));
  const times = known.map((p) => last.files[p].at), from = times.reduce((a, b) => Math.min(a, b)), mark = markOf(schemaText);
  return {
    from, together: times.every((t) => t === from), files: known.length, without: paths.filter((p) => !known.includes(p)),
    schemaChanged: known.some((p) => last.files[p].schema !== mark),
    parts: compareResults(rowsOf((p) => last.files[p].rows), rowsOf((p) => now[p])),
  };

}

// ── Load and save ──────────────────────────────────────────
const keyOf = (folder: string, schema: string) => `results:${JSON.stringify([folder, schema])}`;

//
// @param schema - its id in the list of schemas
//
export const loadResults = (folder: string, schema: string) =>
  idb<LastResults | undefined>('readonly', (s) => s.get(keyOf(folder, schema))).then((r) => (r?.files ? r : null), () => null);

// When the browser is full or does not allow it, there is just nothing to compare with next time.
export const saveResults = (folder: string, schema: string, r: LastResults) => idb('readwrite', (s) => s.put(r, keyOf(folder, schema))).then(() => {}, () => {});

export const forgetResults = (folder: string, schema: string) => idb('readwrite', (s) => s.delete(keyOf(folder, schema)));
