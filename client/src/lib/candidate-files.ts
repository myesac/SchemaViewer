// ----------------------------------------------------------------------------------
//  Name:    candidate-files.ts
//  Author:  Mark Casey
//
//  Purpose: The changes this app makes to the files of the change requests: the status "Landed" for
//           those that are in a released schema, and moving one to another version. The index
//           (README.md) and the links in other files go along. Everything else in a file stays as
//           it is, and either all files are changed or none.
//
//  Exported API:
//   • INDEX_FILE                   → string
//   • landedStatus()               → string | null
//   • StatusChange                 → interface
//   • planLanded()                 → StatusChange[]
//   • saveLanded()                 → Promise<string[]>
//   • isBreaking()                 → boolean
//   • Target, targetsFor()         → interface, Target[]
//   • MovePlan                     → interface
//   • planMove()                   → Promise<MovePlan>
//   • saveMove()                   → Promise<string[]>
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { Candidate } from './candidates';
import { joinPath } from './places';
import { compareVersions, isVersion, nextVersion } from './registry';
import type { Workspace } from './workspace';
import { writeTexts, type TextChange } from './write-texts';

// ── Types ──────────────────────────────────────────────────
interface Change { was: string; after: string }

export interface StatusChange {
  c:     Candidate;
  file:  Change | null;            // null = it says so already, or has no status
  index: Change | null;
}

// Where a request can go to.
export interface Target {
  folder: string;
  kind:   'next' | 'new' | 'released' | 'open';
  note:   string;
}

export interface MovePlan {
  c:       Candidate;
  to:      string;                 // the folder it goes to
  from:    string;                 // the paths of the file
  path:    string;
  row:     'moves' | 'new table' | 'none';         // what happens to its row in the index
  moved:   { before: string; after: string };
  changes: TextChange[];           // the other files, with the index
}

// ── Constants ──────────────────────────────────────────────
export const INDEX_FILE = 'README.md';
const OPEN = 'unassigned';
const STATUS = /^(- \*\*Status:?\*\*:? *)(.*(?:\n {2,}\S.*)*)/mi;
const SEPARATOR = /^\|[\s:|-]+\|\s*$/;
const LINK = /\]\(([^)\s#]+)(#[^)\s]*)?\)/g;

const pathOf = (c: Candidate) => `${c.folder}/${c.file}`;
const numberIn = (row: string) => Number(/SCR-(\d+)/i.exec(row)?.[1] ?? 0);

// ── Status ─────────────────────────────────────────────────
// The version a status says it is in; undefined = it does not say.
const landedIn = (status: string) => /landed (?:in |\()(\d+\.\d+\.\d+)/i.exec(status)?.[1];

//
// The status of a request that is in a released schema. What it said before is kept behind it, unless
// it was only "Approved", and the version is the one the status already names, if any.
// @returns null when it says so already
//
export function landedStatus(status: string, version: string): string | null {

  const was = status.trim();

  if (/^landed\b/i.test(was)) {

    return null;

  }

  const landed = `Landed (${landedIn(was) ?? version})`;
  return !was || /^approved$/i.test(was) ? landed : `${landed}. Earlier: ${was}`;

}

// A row of a table; a "|" in a cell is written as "\|".
const cellsOf = (row: string) => row.split(/(?<!\\)\|/);

// Where the row about a file is in the index, and the column with the status; -1 = there is none.
function findRow(lines: string[], path: string): { at: number; status: number } {

  const at = lines.findIndex((l) => l.startsWith('|') && l.includes(`](${path})`));
  let head = at;

  while (head > 0 && !SEPARATOR.test(lines[head])) {

    head--;

  }

  const status = at < 0 || head < 1 ? -1 : cellsOf(lines[head - 1]).findIndex((c) => c.trim().toLowerCase() === 'status');
  return { at, status: status >= 0 && cellsOf(lines[at]).length === cellsOf(lines[head - 1]).length ? status : -1 };

}

function indexLanded(index: string, c: Candidate): { text: string; change: Change | null } {

  const lines = index.split('\n'), { at, status } = findRow(lines, pathOf(c));

  if (status < 0) {

    return { text: index, change: null };

  }

  const cells = cellsOf(lines[at]), was = cells[status].trim(), after = landedStatus(was, landedIn(c.status) ?? c.folder);          // the same as in the file

  if (after === null) {

    return { text: index, change: null };

  }

  cells[status] = ` ${after} `; lines[at] = cells.join('|');
  return { text: lines.join('\n'), change: { was, after } };

}

function fileLanded(text: string, version: string): { text: string; change: Change | null } {

  const was = STATUS.exec(text)?.[2], after = was === undefined ? null : landedStatus(was, version);
  const plain = (s: string) => s.replace(/\s*\n\s*/g, ' ').trim();
  return after === null ? { text, change: null } : { text: text.replace(STATUS, (_, head: string) => head + after), change: { was: plain(was!), after: plain(after) } };

}

//
// What has to change so that the files and the index say that these requests have landed.
// @param index - the text of the index; '' = there is none
//
export function planLanded(items: Candidate[], index: string): StatusChange[] {

  return items.map((c) => ({ c, file: fileLanded(c.text, c.folder).change, index: indexLanded(index, c).change })).filter((x) => x.file || x.index);

}

//
// Changes the files as they are on disk now.
// @param folder - the change candidates folder, in the root folder
// @returns the paths of the files that were changed
//
export async function saveLanded(ws: Workspace, folder: string, items: Candidate[]): Promise<string[]> {

  const changes: TextChange[] = [], indexPath = joinPath(folder, INDEX_FILE);

  for (const c of items) {

    const path = joinPath(folder, pathOf(c)), before = await ws.read(path);

    if (before !== c.text) {

      throw new Error(`${path} was changed by something else in the meantime. Nothing was saved. Try again.`);

    }

    changes.push({ path, before, after: fileLanded(before, c.folder).text });

  }

  if (await ws.has(indexPath)) {

    const before = await ws.read(indexPath);
    changes.push({ path: indexPath, before, after: items.reduce((text, c) => indexLanded(text, c).text, before) });

  }

  const real = changes.filter((x) => x.before !== x.after);
  await writeTexts(ws, real);
  return real.map((x) => x.path);

}

// ── Links ──────────────────────────────────────────────────
const dirOf = (path: string) => path.split('/').slice(0, -1);

// The path a link in a folder goes to; null when that is outside the root folder.
function resolve(dir: string[], link: string): string | null {

  const out = [...dir];

  for (const part of link.split('/')) {

    if (part === '..') {

      if (!out.length) {

        return null;

      }

      out.pop();

    } else if (part && part !== '.') {

      out.push(part);

    }

  }

  return out.join('/');

}

function relative(dir: string[], path: string): string {

  const to = path.split('/');
  let same = 0;

  while (same < dir.length && same < to.length - 1 && dir[same] === to[same]) {

    same++;

  }

  return [...dir.slice(same).map(() => '..'), ...to.slice(same)].join('/');

}

//
// Corrects the links in a file when another file, or the file itself, moves.
// @param at, then - where the file with the links is now, and will be
// @param from, to - the file that moves
//
function relink(text: string, at: string, then: string, from: string, to: string): string {

  return text.replace(LINK, (all, link: string, anchor: string | undefined) => {

    const path = /^([a-z][a-z0-9+.-]*:|\/)/i.test(link) ? null : resolve(dirOf(at), link);

    if (path === null || (path !== from && at === then)) {

      return all;

    }

    return `](${relative(dirOf(then), path === from ? to : path)}${link.endsWith('/') ? '/' : ''}${anchor ?? ''})`;

  });

}

// ── Where it can go ────────────────────────────────────────
export const isBreaking = (c: Candidate) => /^\W*breaking/i.test(c.breaking);

//
// The versions a request can be for; the most likely one first.
// @param folders  - the folders that have requests now
// @param released - the versions that are released
//
export function targetsFor(c: Candidate, folders: string[], released: string[]): Target[] {

  const all = [...new Set([...folders.filter(isVersion), ...released])].sort(compareVersions);
  const next = all.filter((v) => !released.includes(v)).map((folder): Target => ({ folder, kind: 'next', note: 'not released yet' }));
  const bumps = [['major', 'for breaking changes'], ['minor', 'for additions'], ['patch', 'for corrections']] as const;
  const fresh = bumps.map(([bump, what]): Target => ({ folder: nextVersion(all.at(-1), bump), kind: 'new', note: `new, ${what}` }));
  const fits = (t: Target) => t.folder.endsWith('.0.0') === isBreaking(c);
  const open = folders.find((f) => f.toLowerCase() === OPEN) ?? OPEN;

  return [
    ...[...next, ...fresh].sort((a, b) => Number(fits(b)) - Number(fits(a))),
    ...[...released].sort((a, b) => compareVersions(b, a)).map((folder): Target => ({ folder, kind: 'released', note: 'released already' })),
    { folder: open, kind: 'open' as const, note: 'no version yet' },
  ].filter((t) => t.folder !== c.folder);

}

// ── Moving ─────────────────────────────────────────────────
// Moves the row about a file to the table of another folder, in the order of the numbers.
function moveRow(index: string, path: string, to: string): { text: string; row: MovePlan['row'] } {

  const lines = index.split('\n'), { at } = findRow(lines, path);

  if (at < 0) {

    return { text: index, row: 'none' };

  }

  let head = at;

  while (head > 0 && !SEPARATOR.test(lines[head])) {

    head--;

  }

  const top = lines.slice(Math.max(0, head - 1), head + 1), [row] = lines.splice(at, 1);
  const titleAt = (i: number) => /^## +(\S+)/.exec(lines[i])?.[1] ?? '';
  const section = lines.findIndex((_, i) => titleAt(i).toLowerCase() === to.toLowerCase());
  const next = lines.findIndex((l, i) => i > section && l.startsWith('## ')), end = next < 0 ? lines.length : next;
  const table = section < 0 ? -1 : lines.findIndex((l, i) => i > section && i < end && SEPARATOR.test(l));

  if (table >= 0) {

    let place = table + 1;

    while (lines[place]?.startsWith('|') && numberIn(lines[place]) < numberIn(row)) {

      place++;

    }

    lines.splice(place, 0, row);
    return { text: lines.join('\n'), row: 'moves' };

  }

  if (section >= 0) {

    lines.splice(end, 0, ...top, row, '');
    return { text: lines.join('\n'), row: 'new table' };

  }

  // A new section, before the first higher version or the requests without one.
  const before = lines.findIndex((_, i) => (isVersion(titleAt(i)) && isVersion(to) ? compareVersions(titleAt(i), to) > 0 : /^(unassigned|closed)$/i.test(titleAt(i))));
  lines.splice(before < 0 ? lines.length : before, 0, `## ${to}`, '', ...top, row, '');
  return { text: lines.join('\n'), row: 'new table' };

}

//
// What moving a request to another folder changes. Nothing is written yet.
// @param folder   - the change candidates folder, in the root folder
// @param released - the folder with the released schemas: their release notes link to requests
//
export async function planMove(ws: Workspace, folder: string, released: string, c: Candidate, to: string): Promise<MovePlan> {

  const from = joinPath(folder, pathOf(c)), path = joinPath(folder, to, c.file), indexPath = joinPath(folder, INDEX_FILE);
  const inside = async (dir: string) => ['', ...await (await ws.folder(dir))?.topFolders() ?? []].map((d) => joinPath(dir, d));
  const dirs = [...new Set([...await inside(folder), ...await inside(released)])];
  const files = (await Promise.all(dirs.map(async (d) => (await ws.list(d)).filter((f) => /\.md$/i.test(f)).map((f) => joinPath(d, f))))).flat();
  const before = await ws.read(from), changes: TextChange[] = [];
  let row: MovePlan['row'] = 'none';

  for (const file of files.filter((f) => f !== from)) {

    const text = await ws.read(file);
    let after = relink(text, file, file, from, path);

    if (file === indexPath) {

      ({ text: after, row } = moveRow(after, `${to}/${c.file}`, to));

    }

    if (after !== text) {

      changes.push({ path: file, before: text, after });

    }

  }

  return { c, to, from, path, row, moved: { before, after: relink(before, from, path, from, path) }, changes };

}

//
// @returns the paths of all files that were changed, with the old and the new one
// @throws when something is not as it was planned, or cannot be written; nothing is moved then
//
export async function saveMove(ws: Workspace, { from, path, moved, changes }: MovePlan): Promise<string[]> {

  if (await ws.has(path)) {

    throw new Error(`${path} is there already. Nothing was moved.`);

  }

  if (await ws.read(from) !== moved.before) {

    throw new Error(`${from} was changed by something else in the meantime. Nothing was moved. Try again.`);

  }

  try {

    // Copied first, so that it keeps its line endings.
    await ws.copy(from, path);
    await ws.write(path, moved.after);
    await writeTexts(ws, changes);

  } catch (e) {

    await ws.remove(path).catch(() => undefined);
    throw e;

  }

  try {

    await ws.remove(from);

  } catch (e) {

    await writeTexts(ws, changes.map((x) => ({ path: x.path, before: x.after, after: x.before })));
    await ws.remove(path);
    throw new Error(`${from} could not be removed: ${(e as Error).message}. Nothing was moved.`, { cause: e });

  }

  return [from, path, ...changes.map((x) => x.path)];

}
