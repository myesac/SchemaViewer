// ----------------------------------------------------------------------------------
//  Name:    results-csv.ts
//  Author:  Mark Casey
//
//  Purpose: The errors in the data as a CSV file, to send to whoever owns the data.
//
//  Exported API:
//   • placeText()                  → string
//   • Row                          → type
//   • resultRows()                 → Row[]
//   • toCsv()                      → string
//   • resultsCsv()                 → string
//   • csvName()                    → string
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { placeOfProblem } from './form-places';
import { decodePointer } from './json-paths';
import { getAt } from './schema-model';
import { typedPath } from './schema-paths';
import { parseJson, type Problem } from './validator';

export type Row = (string | number)[];

// Without this mark, Excel does not read the file as UTF-8.
const BOM = '\uFEFF';

// ── Cells ──────────────────────────────────────────────────
//
// A spreadsheet runs text that starts like a formula, and the data can come from anyone: a ' in front
// makes it text. Numbers stay as they are.
//
function cell(v: string | number): string {

  const s = String(v);
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
  return /[",;\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;

}

// For people: /risks/0/category → risks[0].category
export const placeText = (pointer: string) => decodePointer(pointer).reduce((out, s) => (/^\d+$/.test(s) ? `${out}[${s}]` : out ? `${out}.${s}` : s), '');

// ── The file ───────────────────────────────────────────────
//
// @param text - the data the problems were found in
// @returns {Row[]} - entry, place, problem, value found and line of each error
//
export function resultRows(problems: Problem[], text: string): Row[] {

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

  // Only a single value: a whole object would fill the cell.
  const found = (p: Problem) => {

    const pointer = p.about === undefined ? p.path : undefined;
    const v = pointer === undefined || !p.schemaPath ? undefined : getAt(value, typedPath(value, decodePointer(pointer)));
    return v === undefined || (typeof v === 'object' && v !== null) ? '' : String(v);

  };

  return problems.map((p) => [p.entry ?? '', placeText(placeOfProblem(p)), p.message, found(p), lineOf(p.offset)]);

}

export const toCsv = (rows: Row[]) => BOM + rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';

//
// @returns {string} - one row for each error, with the entry when the entries of a list were checked
//
export function resultsCsv(problems: Problem[], text: string): string {

  const rows = [['Entry', 'Place', 'Problem', 'Value found', 'Line'], ...resultRows(problems, text)];
  return toCsv(problems.some((p) => p.entry !== undefined) ? rows : rows.map((r) => r.slice(1)));

}

//
// @returns {string} - e.g. "ACA errors (venue-definition 2.1.0).csv"
//
export function csvName(data: string, schema: string): string {

  const base = (s: string) => s.replace(/(\.schema)?\.json$/i, '').replace(/[\\/:*?"<>|]/g, '-');
  return `${base(data) || 'data'} errors${schema ? ` (${base(schema)})` : ''}.csv`;

}
