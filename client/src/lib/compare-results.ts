// ----------------------------------------------------------------------------------
//  Name:    compare-results.ts
//  Author:  Mark Casey
//
//  Purpose: What changed between two results: which errors are fixed, new, or still there. The
//           earlier result comes from another data file or from an exported CSV file.
//
//  Exported API:
//   • ResultRow, RowGroup          → interfaces
//   • rowsOf()                     → ResultRow[]
//   • readExport()                 → ResultRow[]
//   • compareResults()             → { fixed, fresh, same }
//   • groupRows()                  → RowGroup[]
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { placeOfProblem } from './form-places';
import { placeText } from './results-csv';
import type { Problem } from './validator';

// ── Types ──────────────────────────────────────────────────
export interface ResultRow {
  entry:    string;                    // '' when the whole file was checked
  place:    string;                    // as in the export, e.g. risks[0].category
  message:  string;
  problem?: Problem;                   // to go to it; only for the data that is open
}

export interface RowGroup { key: string; message: string; where: string; rows: ResultRow[] }

// ── Reading ────────────────────────────────────────────────
export const rowsOf = (problems: Problem[]): ResultRow[] =>
  problems.map((p) => ({ entry: p.entry ?? '', place: placeText(placeOfProblem(p)), message: p.message, problem: p }));

// The cells of a CSV text.
function cells(text: string, separator: string): string[][] {

  const rows: string[][] = [[]];
  let cell = '', quoted = false;

  for (let i = 0; i < text.length; i++) {

    const c = text[i];

    if (quoted) {

      if (c === '"' && text[i + 1] === '"') {

        cell += c; i++;

      } else if (c === '"') {

        quoted = false;

      } else {

        cell += c;

      }

    } else if (c === '"') {

      quoted = true;

    } else if (c === separator) {

      rows.at(-1)!.push(cell); cell = '';

    } else if (c === '\n') {

      rows.at(-1)!.push(cell); cell = '';
      rows.push([]);

    } else if (c !== '\r') {

      cell += c;

    }

  }

  rows.at(-1)!.push(cell);
  return rows.filter((r) => r.some(Boolean));

}

//
// Reads an exported file, also after Excel saved it again with its own separator.
// @throws when it is another kind of file
//
export function readExport(text: string): ResultRow[] {

  const body = text.replace(/^\uFEFF/, '');
  const head = body.slice(0, (body.indexOf('\n') + 1 || body.length + 1) - 1);
  const [names = [], ...rows] = cells(body, [',', ';', '\t'].find((s) => head.includes(s)) ?? ',');
  const at = (n: string) => names.indexOf(n);

  if (at('File') >= 0) {

    throw new Error('This export is about several files. Choose one that was made from a single file.');

  }

  if (at('Place') < 0 || at('Problem') < 0) {

    throw new Error('This is not a file that was made with Export CSV.');

  }

  // The export puts a ' in front of what a spreadsheet would run as a formula.
  const cell = (r: string[], n: string) => (r[at(n)] ?? '').replace(/^'(?=[=+\-@\t])/, '');
  return rows.map((r) => ({ entry: cell(r, 'Entry'), place: cell(r, 'Place'), message: cell(r, 'Problem') }));

}

// ── Comparing ──────────────────────────────────────────────
const anyItem = (place: string) => place.replace(/\[\d+\]/g, '[]');

//
// @returns fixed: only in the earlier result; fresh: only in the result now; same: in both
//
export function compareResults(before: ResultRow[], now: ResultRow[]): { fixed: ResultRow[]; fresh: ResultRow[]; same: ResultRow[] } {

  let left = before, fresh = now;

  // First the same place, then the same place in any item: an item that was added or removed moves the others.
  for (const placeOf of [(p: string) => p, anyItem]) {

    const key = (r: ResultRow) => JSON.stringify([r.entry, placeOf(r.place), r.message]);
    const open = new Map<string, number>();
    left.forEach((r) => open.set(key(r), (open.get(key(r)) ?? 0) + 1));

    const take = (r: ResultRow, from: Map<string, number>) => {

      const n = from.get(key(r)) ?? 0;
      from.set(key(r), n - 1);
      return n > 0;

    };

    const matched = new Map<string, number>();
    fresh = fresh.filter((r) => {

      if (!take(r, open)) {

        return true;

      }

      matched.set(key(r), (matched.get(key(r)) ?? 0) + 1);
      return false;

    });
    left = left.filter((r) => !take(r, matched));

  }

  const isNew = new Set(fresh);
  return { fixed: left, fresh, same: now.filter((r) => !isNew.has(r)) };

}

//
// @returns {RowGroup[]} - by cause, the one with most errors first
//
export function groupRows(rows: ResultRow[]): RowGroup[] {

  const groups = new Map<string, RowGroup>();

  for (const r of rows) {

    const where = anyItem(r.place), key = JSON.stringify([r.message, where]);
    const g = groups.get(key);
    g ? g.rows.push(r) : groups.set(key, { key, message: r.message, where, rows: [r] });

  }

  return [...groups.values()].sort((a, b) => b.rows.length - a.rows.length);

}
