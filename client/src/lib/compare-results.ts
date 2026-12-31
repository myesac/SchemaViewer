// ----------------------------------------------------------------------------------
//  Name:    compare-results.ts
//  Author:  Mark Casey
//
//  Purpose: What changed between two results: which errors are fixed, new, or still there. The
//           earlier result comes from another data file or from an exported list of errors.
//
//  Exported API:
//   • ResultRow, RowGroup, Changes → interfaces
//   • rowsOf()                     → ResultRow[]
//   • readExport()                 → ResultRow[]
//   • compareResults()             → { fixed, fresh, same }
//   • groupRows()                  → RowGroup[]
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { ERROR_EXPORT } from './config';
import { placeOfProblem } from './form-places';
import { placeText, type ErrorExport } from './results-json';
import { fileName } from './text';
import type { Problem } from './validator';

// ── Types ──────────────────────────────────────────────────
export interface ResultRow {
  file?:    string;                    // when several files were checked
  entry:    string;                    // '' when the whole file was checked
  place:    string;                    // as in the export, e.g. risks[0].category
  message:  string;
  problem?: Problem;                   // to go to it; only for the data that is open
}

export interface Changes { fixed: ResultRow[]; fresh: ResultRow[]; same: ResultRow[] }

export interface RowGroup { key: string; message: string; where: string; rows: ResultRow[] }

// ── Reading ────────────────────────────────────────────────
export const rowsOf = (problems: Problem[]): ResultRow[] =>
  problems.map((p) => ({ entry: p.entry ?? '', place: placeText(placeOfProblem(p)), message: p.message, problem: p }));

// The part of an export that is about a file: the only one, else the one with its path or its name.
function partFor(files: ErrorExport['files'], path: string) {

  const named = files.filter((f) => fileName(f.file) === fileName(path));
  return files.length === 1 ? files[0] : files.find((f) => f.file === path) ?? (named.length === 1 ? named[0] : undefined);

}

//
// Reads errors that were exported as JSON.
// @param path - the data to compare with, to find its part when the export is about several files
// @throws when it is another kind of file, or not about this data
//
export function readExport(text: string, path: string): ResultRow[] {

  let v: Partial<ErrorExport> | null = null;

  try {

    v = JSON.parse(text.replace(/^\uFEFF/, ''));

  } catch { /* not JSON at all: the same answer as for other JSON */ }

  if (v?.format !== ERROR_EXPORT || !Array.isArray(v.files) || !v.files.every((f) => typeof f?.file === 'string' && Array.isArray(f.errors))) {

    throw new Error('This is not a file that was made with Export, as JSON.');

  }

  if (v.version !== 1) {

    throw new Error('This file was made with a newer version of the app. Reload the page and try again.');

  }

  const part = partFor(v.files, path);

  if (!part) {

    throw new Error(`This export is about ${v.files.length} files, and ${path ? `${fileName(path)} is not one of them` : 'the open data has no file name to find it by'}.`);

  }

  return part.errors.map((e) => ({ entry: String(e?.entry ?? ''), place: String(e?.place ?? ''), message: String(e?.problem ?? '') }));

}

// ── Comparing ──────────────────────────────────────────────
const anyItem = (place: string) => place.replace(/\[\d+\]/g, '[]');

//
// @returns fixed: only in the earlier result; fresh: only in the result now; same: in both
//
export function compareResults(before: ResultRow[], now: ResultRow[]): Changes {

  let left = before, fresh = now;

  // First the same place, then the same place in any item: an item that was added or removed moves the others.
  for (const placeOf of [(p: string) => p, anyItem]) {

    const key = (r: ResultRow) => JSON.stringify([r.file, r.entry, placeOf(r.place), r.message]);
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
