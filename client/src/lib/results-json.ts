// ----------------------------------------------------------------------------------
//  Name:    results-json.ts
//  Author:  Mark Casey
//
//  Purpose: The errors in the data as a JSON file, to send to whoever owns the data, or to compare
//           with later. For Excel there is a CSV file with the same errors, see results-csv.ts.
//
//  Exported API:
//   • ExportKind                   → type ('json' | 'csv')
//   • ExportedError, ExportedFile, ErrorExport → interfaces
//   • placeText()                  → string
//   • exportedErrors()             → ExportedError[]
//   • resultsJson()                → string
//   • exportText()                 → string
//   • exportName()                 → string
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { ERROR_EXPORT } from './config';
import { placeOfProblem } from './form-places';
import { decodePointer } from './json-paths';
import { resultsCsv } from './results-csv';
import { getAt } from './schema-model';
import { typedPath } from './schema-paths';
import { pretty } from './text';
import { parseJson, type Problem } from './validator';

// ── Types ──────────────────────────────────────────────────
export type ExportKind = 'json' | 'csv';

export interface ExportedError {
  entry?: string;                      // when the entries of a list were checked, such as an airline
  place:  string;                      // e.g. risks[0].category; '' = the whole entry or file
  problem: string;
  value?: string | number | boolean | null;      // what is there now, when it is a single value
  line:   number;
}

export interface ExportedFile { file: string; errors: ExportedError[] }

// The same for one file and for several. "format" comes first, so a large file is recognised by its start.
export interface ErrorExport {
  format:  typeof ERROR_EXPORT;
  version: 1;
  created: string;                     // when, as an ISO date and time
  schema:  string;
  files:   ExportedFile[];             // also the ones without errors
}

// ── Errors ─────────────────────────────────────────────────
// For people: /risks/0/category → risks[0].category
export const placeText = (pointer: string) => decodePointer(pointer).reduce((out, s) => (/^\d+$/.test(s) ? `${out}[${s}]` : out ? `${out}.${s}` : s), '');

//
// @param text - the data the problems were found in
//
export function exportedErrors(problems: Problem[], text: string): ExportedError[] {

  const { value } = parseJson(text);
  const lines: number[] = [];                 // where each line ends

  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) {

    lines.push(i);

  }

  const lineOf = (offset: number) => {

    let from = 0, to = lines.length;

    while (from < to) {

      const mid = (from + to) >> 1;
      lines[mid] < offset ? from = mid + 1 : to = mid;

    }

    return from + 1;

  };

  // Not a whole object or list, which can be most of the file.
  const found = (p: Problem) => {

    const v = p.about !== undefined || !p.schemaPath ? undefined : getAt(value, typedPath(value, decodePointer(p.path)));
    return v === undefined || (typeof v === 'object' && v !== null) ? {} : { value: v as ExportedError['value'] };

  };

  return problems.map((p) => ({ ...(p.entry === undefined ? {} : { entry: p.entry }), place: placeText(placeOfProblem(p)), problem: p.message, ...found(p), line: lineOf(p.offset) }));

}

// ── The file ───────────────────────────────────────────────
export const resultsJson = (files: ExportedFile[], schema: string, at = new Date()) =>
  pretty({ format: ERROR_EXPORT, version: 1, created: at.toISOString(), schema, files } satisfies ErrorExport) + '\n';

export const exportText = (kind: ExportKind, files: ExportedFile[], schema: string, at?: Date) => (kind === 'csv' ? resultsCsv(files) : resultsJson(files, schema, at));

//
// @returns {string} - e.g. "ACA errors (venue-definition 2.1.0).json"
//
export function exportName(data: string, schema: string, kind: ExportKind): string {

  const base = (s: string) => s.replace(/(\.schema)?\.json$/i, '').replace(/[\\/:*?"<>|]/g, '-');
  return `${base(data) || 'data'} errors${schema ? ` (${base(schema)})` : ''}.${kind}`;

}
