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
import { AirlineTally, type AirlineResult } from './airline-results';
import { fixFor, rowsFor, type Fix } from './fix-all';
import type { ErrorRow } from './last-results';
import { groupProblems, type ProblemGroup } from './problem-groups';
import { exportedErrors, type ExportedFile } from './results-json';
import { findSampleLists, listEntries, listFor, withAlike } from './sample-lists';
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
  entries: { total: number; invalid: number; releases?: number } | null;     // null = the whole file was checked; releases: how many were left out
  note?:   string;                     // why it could not be checked
}

export interface FileCause extends Omit<ProblemGroup, 'problems'> {      // the names are the paths of the files
  errors: number;                      // how many errors it gives
  fix: Fix | null;                     // null = cannot be corrected in one go
}

export interface FilesCheck {
  files:  FileResult[];
  causes: FileCause[];
  airlines: AirlineResult[];           // none when the files are not about several airlines
  errors: Record<string, ErrorRow[]>;  // by path, without the files that could not be read
  exported: ExportedFile[];            // every error, for the export
}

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
  const results: FileResult[] = [], problems: Problem[] = [], exported: ExportedFile[] = [];
  const errors: FilesCheck['errors'] = {};
  const fixes = new Map<string, Fix | null>();      // by the key of the cause
  const airlines = new AirlineTally();

  for (const [i, { path, text }] of files.entries()) {

    onProgress?.(i);
    await new Promise((r) => setTimeout(r));

    const data = parseJson(text).value;
    const lists = withAlike(value, data, findSampleLists(data)), list = listFor(listId, value, data, lists);
    const r = validateAll(s.text, text, s.draft, s.externals, s.baseUri, list, Infinity);

    if (!r.schemaUsable) {

      throw new Error(schemaTrouble(r));

    }

    // A problem without a place in the schema is a mistake in the JSON itself.
    const broken = r.dataProblems.some((p) => !p.schemaPath);
    const note = r.dataValid === null ? 'The file is empty' : broken ? 'Not valid JSON' : undefined;
    results.push({ path, ok: r.dataValid === true, errors: r.dataErrors, entries: r.entries && { total: r.entries.total, invalid: r.entries.invalid, releases: lists.find((l) => l.id === list)?.spread?.releases }, note });
    const mine = r.dataValid === null ? [{ place: '', problem: note!, line: 1 }] : exportedErrors(r.dataProblems, text);
    exported.push({ file: path, errors: mine });

    if (!note) {

      errors[path] = mine.map((e): ErrorRow => [e.entry ?? '', e.place, e.problem]);

    }

    if (note) {

      const unread: Problem = { id: path, severity: 'error', message: note, path: '', entry: path, offset: 0, length: 0 };
      problems.push(unread); airlines.add(path, undefined, [], [unread]);

    } else {

      airlines.add(path, data, list ? listEntries(data, list) : [], r.dataProblems);

      for (const p of r.dataProblems) {

        problems.push({ ...p, within: p.within ?? p.path, entry: path });

      }

      for (const g of groupProblems(r.dataProblems)) {

        let fix = fixes.get(g.key);

        if (fix === undefined) {

          fix = fixFor(g, value, data);
          fix = fix && { ...fix, rows: [] };
          fixes.set(g.key, fix);

        }

        for (const x of fix ? rowsFor(g, data) : []) {

          fix!.rows.push({ ...x, file: path, codes: [...x.codes, fileName(path).replace(/\.json$/i, '')] });

        }

      }

    }

  }

  return { files: results, errors, airlines: airlines.results(), causes: groupProblems(problems).map(({ problems: found, ...c }) => ({ ...c, errors: found.length, fix: fixes.get(c.key) ?? null })), exported };

}
