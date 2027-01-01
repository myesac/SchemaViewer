// ----------------------------------------------------------------------------------
//  Name:    candidate-index.ts
//  Author:  Mark Casey
//
//  Purpose: The index of the change requests (README.md): a table for each version, with a row for
//           each request. Only the rows are changed; every other line stays as it is. The columns
//           are found by their names.
//
//  Exported API:
//   • INDEX_FILE                   → string
//   • RowChange                    → type
//   • rowOf()                      → Record<string, string> | null
//   • setCells()                   → string
//   • moveRow(), addRow()          → { text, row }
//   • newIndex()                   → string
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { compareVersions, isVersion } from './registry';

// ── Types ──────────────────────────────────────────────────
// What happens to a row that goes to another table.
export type RowChange = 'moves' | 'new table' | 'none';

interface Found {
  at:      number;                 // the line of the row
  sep:     number;                 // the line under the names of the columns
  columns: string[];               // in lower case, with the empty parts beside the outer bars
  cells:   string[];
}

// ── Constants ──────────────────────────────────────────────
export const INDEX_FILE = 'README.md';
const SEPARATOR = /^\|[\s:|-]+\|\s*$/;
const COLUMNS = ['ID', 'Change', 'Breaking?', 'Priority', 'Status', 'Approved'];

// ── Rows ───────────────────────────────────────────────────
// A "|" in a cell is written as "\|".
const cellsOf = (row: string) => row.split(/(?<!\\)\|/);
const columnsOf = (head: string) => cellsOf(head).map((x) => x.trim().toLowerCase());
const numberIn = (row: string) => Number(/SCR-(\d+)/i.exec(row)?.[1] ?? 0);

// The row that links to a file; null when there is none, or when it does not fit its table.
function find(lines: string[], path: string): Found | null {

  const at = lines.findIndex((l) => l.startsWith('|') && l.includes(`](${path})`));
  let sep = at;

  while (sep > 0 && !SEPARATOR.test(lines[sep])) {

    sep--;

  }

  if (at < 0 || sep < 1) {

    return null;

  }

  const columns = columnsOf(lines[sep - 1]), cells = cellsOf(lines[at]);
  return { at, sep, columns, cells };

}

//
// The cells of the row about a file, by the name of the column in lower case.
// @param path - of the file, as the index links to it
//
export function rowOf(index: string, path: string): Record<string, string> | null {

  const row = find(index.split('\n'), path);
  return row && row.cells.length === row.columns.length ? Object.fromEntries(row.columns.flatMap((name, i) => (name ? [[name, row.cells[i].trim()]] : []))) : null;

}

// A cell is one line, and a "|" in it needs a "\".
const written = (value: string) => value.replace(/\s*\n\s*/g, ' ').replace(/(?<!\\)\|/g, '\\|');

// Changes cells in the row about a file. Columns that are not in the table are skipped.
export function setCells(index: string, path: string, values: Record<string, string>): string {

  const lines = index.split('\n'), row = find(lines, path);

  if (!row || row.cells.length !== row.columns.length) {

    return index;

  }

  const now = (cell: string, name: string) => (Object.hasOwn(values, name) && written(values[name]) !== cell.trim() ? ` ${written(values[name])} ` : cell);
  lines[row.at] = row.cells.map((cell, i) => now(cell, row.columns[i])).join('|');
  return lines.join('\n');

}

// ── Tables ─────────────────────────────────────────────────
const titleAt = (lines: string[], i: number) => /^## +(\S+)/.exec(lines[i])?.[1] ?? '';

// Where the part about a folder starts, ends, and has its table; -1 = there is none.
function partOf(lines: string[], folder: string) {

  const start = lines.findIndex((_, i) => titleAt(lines, i).toLowerCase() === folder.toLowerCase());
  const next = lines.findIndex((l, i) => i > start && l.startsWith('## ')), end = next < 0 ? lines.length : next;
  return { start, end, sep: start < 0 ? -1 : lines.findIndex((l, i) => i > start && i < end && SEPARATOR.test(l)) };

}

//
// Puts a row in the table of a folder, in the order of the numbers.
// @param top - the two lines above a table, for when this folder has none yet
//
function insert(lines: string[], top: string[], row: string, folder: string): { text: string; row: RowChange } {

  const { start, end, sep } = partOf(lines, folder);

  if (sep >= 0) {

    let place = sep + 1;

    while (lines[place]?.startsWith('|') && numberIn(lines[place]) < numberIn(row)) {

      place++;

    }

    lines.splice(place, 0, row);
    return { text: lines.join('\n'), row: 'moves' };

  }

  if (start >= 0) {

    lines.splice(end, 0, ...top, row, '');
    return { text: lines.join('\n'), row: 'new table' };

  }

  // A new part, before the first higher version or the requests without one.
  const before = lines.findIndex((_, i) => {

    const title = titleAt(lines, i);
    return isVersion(title) && isVersion(folder) ? compareVersions(title, folder) > 0 : /^(unassigned|closed)$/i.test(title);

  });

  lines.splice(before < 0 ? lines.length : before, 0, `## ${folder}`, '', ...top, row, '');
  return { text: lines.join('\n'), row: 'new table' };

}

// Moves the row about a file to the table of another folder.
export function moveRow(index: string, path: string, folder: string): { text: string; row: RowChange } {

  const lines = index.split('\n'), found = find(lines, path);

  if (!found) {

    return { text: index, row: 'none' };

  }

  const top = lines.slice(found.sep - 1, found.sep + 1), [row] = lines.splice(found.at, 1);
  return insert(lines, top, row, folder);

}

//
// Adds a row about a new request.
// @param values - the cells by the name of the column, in lower case; the others stay empty
//
export function addRow(index: string, folder: string, values: Record<string, string>): { text: string; row: RowChange } {

  const lines = index.split('\n'), { sep } = partOf(lines, folder);
  // The table of this folder, or else the first one with requests.
  const like = sep >= 0 ? sep : lines.findIndex((l, i) => SEPARATOR.test(l) && columnsOf(lines[i - 1] ?? '')[1] === 'id');

  if (like < 1) {

    return { text: index, row: 'none' };

  }

  const columns = columnsOf(lines[like - 1]);
  return insert(lines, lines.slice(like - 1, like + 1), columns.map((name, i) => (i && i < columns.length - 1 ? ` ${written(values[name] ?? '')} ` : '')).join('|'), folder);

}

// ── A new index ────────────────────────────────────────────
//
// For a schema that has no change requests yet.
// @param title - of the schema
// @param rules - the link to the index that has the words, the statuses and the template
//
export const newIndex = (title: string, rules: string) => `# ${title}: change candidates

Proposed changes to this schema, one file per change request (\`SCR-nnn\`), in a folder for the version it is for.
The words, the statuses and the template are the same as in [the other change candidates](${rules}).

## unassigned

| ${COLUMNS.join(' | ')} |
|${'---|'.repeat(COLUMNS.length)}
`;
