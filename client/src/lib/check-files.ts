// ----------------------------------------------------------------------------------
//  Name:    check-files.ts
//  Author:  Mark Casey
//
//  Purpose: Checks several data files with one schema and puts the results together.
//
//  Exported API:
//   • DataFile, FileCause, FileResult, FilesCheck, FilesToCheck → interfaces
//   • schemaTrouble()              → string
//   • checkDataFiles()             → Promise<FilesCheck>
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { SchemaToCheck } from './airline-files';
import { fixFor, rowsFor, type Fix } from './fix-all';
import { groupProblems, type ProblemGroup } from './problem-groups';
import { resultRows, toCsv, type Row } from './results-csv';
import { findSampleLists, guessList } from './sample-lists';
import { fileName } from './text';
import { parseJson, validateAll, type Problem, type ValidationResult } from './validator';

// ── Types ──────────────────────────────────────────────────
export interface DataFile { path: string; text: string }

export interface FilesToCheck {
  files:   DataFile[];
  schema:  SchemaToCheck;
  listId?: string;                     // the list chosen for this schema before; otherwise it is found for each file
}

export interface FileResult {
  path:    string;
  ok:      boolean;
  errors:  number;
  entries: { total: number; invalid: number } | null;     // null = the whole file was checked
  note?:   string;                     // why it could not be checked
}

export interface FileCause extends Omit<ProblemGroup, 'problems'> {      // the names are the paths of the files
  fix:    Fix | null;                  // its first MAX_PLACES places; null = cannot be corrected in one go
  places: number;                      // how many there are
}

export interface FilesCheck {
  files:  FileResult[];
  causes: FileCause[];
  csv:    string;
}

// The most rows a table for corrections has.
const MAX_PLACES = 1_000;

// ── Checking ───────────────────────────────────────────────
//
// Why nothing can be checked with this schema, for people.
//
export const schemaTrouble = (r: ValidationResult) => (r.loadingRefs ? 'The schemas it refers to are still being read. Try again in a moment.'
  : `The schema has an error: ${r.schemaProblems.find((p) => p.severity === 'error')?.message ?? 'it cannot be used'}`);

//
// Each file is checked as it is when it is opened: every entry of a list the schema fits, or the
// whole file.
// @throws when the schema itself cannot be used
//
export async function checkDataFiles({ files, schema: s, listId }: FilesToCheck, onProgress?: (done: number) => void): Promise<FilesCheck> {

  const { value } = parseJson(s.text);
  const results: FileResult[] = [], problems: Problem[] = [], rows: Row[] = [];
  const fixes = new Map<string, { fix: Fix | null; places: number }>();      // by the key of the cause

  for (const [i, { path, text }] of files.entries()) {

    onProgress?.(i);
    await new Promise((r) => setTimeout(r));

    const data = parseJson(text).value;
    const r = validateAll(s.text, text, s.draft, s.externals, s.baseUri, listId ?? guessList(value, data, findSampleLists(data)), Infinity);

    if (!r.schemaUsable) {

      throw new Error(schemaTrouble(r));

    }

    // A problem without a place in the schema is a mistake in the JSON itself.
    const broken = r.dataProblems.some((p) => !p.schemaPath);
    const note = r.dataValid === null ? 'The file is empty' : broken ? 'Not valid JSON' : undefined;
    results.push({ path, ok: r.dataValid === true, errors: r.dataErrors, entries: r.entries && { total: r.entries.total, invalid: r.entries.invalid }, note });
    rows.push(...(r.dataValid === null ? [['', '', note!, '', 1]] : resultRows(r.dataProblems, text)).map((x) => [path, ...x]));

    if (note) {

      problems.push({ id: path, severity: 'error', message: note, path: '', entry: path, offset: 0, length: 0 });

    } else {

      for (const p of r.dataProblems) {

        problems.push({ ...p, within: p.within ?? p.path, entry: path });

      }

      for (const g of groupProblems(r.dataProblems)) {

        let f = fixes.get(g.key);

        if (!f) {

          const fix = fixFor(g, value, data);
          fixes.set(g.key, f = { fix: fix && { ...fix, rows: [] }, places: 0 });

        }

        if (f.fix) {

          const found = rowsFor(g, data);
          f.places += found.length;
          f.fix.rows.push(...found.slice(0, MAX_PLACES - f.fix.rows.length).map((x) => ({ ...x, file: path, codes: [...x.codes, fileName(path).replace(/\.json$/i, '')] })));

        }

      }

    }

  }

  return { files: results, causes: groupProblems(problems).map(({ problems: _, ...c }) => ({ ...c, ...(fixes.get(c.key) ?? { fix: null, places: 0 }) })), csv: toCsv([['File', 'Entry', 'Place', 'Problem', 'Value found', 'Line'], ...rows]) };

}
