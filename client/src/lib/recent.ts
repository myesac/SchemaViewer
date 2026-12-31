// ----------------------------------------------------------------------------------
//  Name:    recent.ts
//  Author:  Mark Casey
//
//  Purpose: The files worked on last and what checking them gave, for the start page. Only
//           names and the result are kept, in this browser.
//
//  Exported API:
//   • Recent                       → interface
//   • loadRecent()                 → Recent[]
//   • saveRecent()                 → void
//   • addRecent()                  → Recent[]
//   • sameFiles()                  → boolean
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { Doc } from './session';

// ── Types ──────────────────────────────────────────────────
export interface Recent {
  folder:  string;                              // the name of the open folder
  data?:   string;                              // paths in that folder
  schema?: { path: string } | { outside: NonNullable<Doc['outside']> } | { released: NonNullable<Doc['released']> };
  result?: { ok: boolean; text: string };       // not set when there was nothing to check
  at:      number;                              // when, in ms
}

// ── Constants ──────────────────────────────────────────────
const KEY = 'schema-explorer.recent.v1';
const MAX = 6;

// ── The list ───────────────────────────────────────────────
const schemaKey = ({ schema: s }: Recent) => (!s ? '' : 'path' in s ? s.path : 'outside' in s ? `${s.outside.folder}/${s.outside.path}` : `${s.released.schema}@${s.released.version}`);

export const sameFiles = (a: Recent, b: Recent) => a.folder === b.folder && a.data === b.data && schemaKey(a) === schemaKey(b);

//
// @returns {Recent[]} - the list with this entry first, in place of an earlier one for the same files
//
export const addRecent = (list: Recent[], r: Recent): Recent[] => [r, ...list.filter((x) => !sameFiles(x, r))].slice(0, MAX);

// ── Load and save ──────────────────────────────────────────
export function loadRecent(): Recent[] {

  try {

    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list.filter((r) => typeof r?.folder === 'string' && typeof r.at === 'number' && (r.data || r.schema)) : [];

  } catch {

    return [];

  }

}

export function saveRecent(list: Recent[]): void {

  try {

    if (list.length) {

      localStorage.setItem(KEY, JSON.stringify(list));

    } else {

      localStorage.removeItem(KEY);

    }

  } catch { /* storage is full or blocked: the list is just not remembered */ }

}
