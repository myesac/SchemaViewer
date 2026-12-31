// ----------------------------------------------------------------------------------
//  Name:    results-csv.ts
//  Author:  Mark Casey
//
//  Purpose: The exported errors as a CSV file, for people who open them in Excel.
//
//  Exported API:
//   • resultsCsv()                 → string
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { ExportedFile } from './results-json';

// ── Types ──────────────────────────────────────────────────
type Cell = string | number | boolean | null | undefined;

// ── Constants ──────────────────────────────────────────────
// Without this mark, Excel does not read the file as UTF-8.
const BOM = '\uFEFF';

// ── Cells ──────────────────────────────────────────────────
//
// A spreadsheet runs text that starts like a formula, and the data can come from anyone: a ' in front
// makes it text. Numbers stay as they are.
//
function cell(v: Cell): string {

  const s = v === undefined ? '' : String(v);
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s;
  return /[",;\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;

}

// ── The file ───────────────────────────────────────────────
//
// @returns {string} - one row for each error, with the file when there are several, and the entry
//                     when the entries of a list were checked
//
export function resultsCsv(files: ExportedFile[]): string {

  const several = files.length > 1, entries = files.some((f) => f.errors.some((e) => e.entry !== undefined));

  const row = (file: Cell, entry: Cell, ...rest: Cell[]) => [...(several ? [file] : []), ...(entries ? [entry] : []), ...rest].map(cell).join(',');
  const rows = files.flatMap((f) => f.errors.map((e) => row(f.file, e.entry, e.place, e.problem, e.value, e.line)));
  return BOM + [row('File', 'Entry', 'Place', 'Problem', 'Value found', 'Line'), ...rows].join('\r\n') + '\r\n';

}
