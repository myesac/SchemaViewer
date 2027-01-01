// ----------------------------------------------------------------------------------
//  Name:    candidate-files.ts
//  Author:  Mark Casey
//
//  Purpose: The changes this app makes to the files of the change requests: the status "Landed" for
//           those that are in a released schema, another version or status for one of them, the
//           decision on it, its text, and a new one. The index (README.md) and the links in other files go
//           along. Everything else in a file stays as it is, and either all files are changed or none.
//
//  Exported API:
//   • StatusChange                 → interface
//   • planLanded()                 → StatusChange[]
//   • saveLanded()                 → Promise<string[]>
//   • isBreaking()                 → boolean
//   • Target, targetsFor()         → interface, Target[]
//   • Edit, EditPlan               → interfaces
//   • approvalAfter(), approvalGap() → string
//   • planEdit()                   → Promise<EditPlan>
//   • saveEdit()                   → Promise<string[]>
//   • EditsPlan, planEdits(), saveEdits() → the same for several requests together
//   • textProblem(), cellsAfter()  → string, Record<string, string>
//   • saveText()                   → Promise<string[]>
//   • nextId(), idsIn()            → string, Promise<string[]>
//   • Beside, saveNew()            → interface, Promise<string[]>
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { addRow, INDEX_FILE, moveRow, rowOf, setCells, type RowChange } from './candidate-index';
import { decidedStatus, decisionLine, fileFor, landedIn, landedStatus, newText, setStatus, shortStatus, stateOf, statusAfter, templateIn, withDecision, type Decision, type NewRequest } from './candidate-text';
import { parseCandidate, type Candidate } from './candidates';
import { relink } from './md-links';
import { joinPath } from './places';
import { PlannedFiles, type Folder } from './planned-files';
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

// What to change in a request; what is left out stays.
export interface Edit {
  to?:       string;               // the folder it goes to
  status?:   string;
  decision?: Decision;             // also sets the status
}

export interface EditPlan {
  c:       Candidate;
  to:      string;
  from:    string;                 // the paths of the file, the same when it does not move
  path:    string;
  row:     RowChange;              // what happens to its row in the index when it moves
  status:  Change | null;
  text:    { before: string; after: string };
  changes: TextChange[];           // the other files, with the index
}

interface Move { from: string; path: string; before: string; after: string }

// What changes for several requests, with one text before and after for each file.
export interface EditsPlan { plans: EditPlan[]; moves: Move[]; changes: TextChange[] }

// ── Constants ──────────────────────────────────────────────
const OPEN = 'unassigned';

const pathOf = (c: Candidate) => `${c.folder}/${c.file}`;
const changedMeanwhile = (path: string) => new Error(`${path} was changed by something else in the meantime. Nothing was saved. Try again.`);

// ── Landed ─────────────────────────────────────────────────
function indexLanded(index: string, c: Candidate): { text: string; change: Change | null } {

  const was = rowOf(index, pathOf(c))?.status, after = was === undefined ? null : landedStatus(was, landedIn(c.status) ?? c.folder);          // the same as in the file
  return after === null ? { text: index, change: null } : { text: setCells(index, pathOf(c), { status: after }), change: { was: was!, after } };

}

const fileLanded = (c: Candidate) => setStatus(c.text, (was) => landedStatus(was, c.folder) ?? was);

// The status before and after, when a file is changed.
function statusChange(c: Candidate, after: string): Change | null {

  return after === c.text ? null : { was: c.status, after: parseCandidate(after, c.folder, c.file).status };

}

//
// What has to change so that the files and the index say that these requests have landed.
// @param index - the text of the index; '' = there is none
//
export function planLanded(items: Candidate[], index: string): StatusChange[] {

  return items.map((c) => ({ c, file: statusChange(c, fileLanded(c)), index: indexLanded(index, c).change })).filter((x) => x.file || x.index);

}

//
// Changes the files as they are on disk now.
// @param folder - the change candidates folder, in the root folder
// @returns the paths of the files that were changed
//
export async function saveLanded(ws: Workspace, folder: string, items: Candidate[]): Promise<string[]> {

  const changes: TextChange[] = items.map((c) => ({ path: joinPath(folder, pathOf(c)), before: c.text, after: fileLanded(c) })), indexPath = joinPath(folder, INDEX_FILE);

  if (await ws.has(indexPath)) {

    const before = await ws.read(indexPath);
    changes.push({ path: indexPath, before, after: items.reduce((text, c) => indexLanded(text, c).text, before) });

  }

  const real = changes.filter((x) => x.before !== x.after);
  await writeTexts(ws, real);
  return real.map((x) => x.path);

}

// ── Where it can go ────────────────────────────────────────
export const isBreaking = (c: Pick<Candidate, 'breaking'>) => /^\W*breaking/i.test(c.breaking);

//
// The versions a request can be for; the most likely one first.
// @param folders  - the folders that have requests now
// @param released - the versions that are released
//
export function targetsFor(c: Pick<Candidate, 'folder' | 'breaking'>, folders: string[], released: string[]): Target[] {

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
  ].filter((t, i, list) => t.folder !== c.folder && list.findIndex((x) => x.folder === t.folder) === i);          // the first version is the same for every kind of change

}

// ── Changing one request ───────────────────────────────────
// What the "Approved" column says after an approval: who and when, behind what was there.
export function approvalAfter(was: string, { outcome, who, on }: Decision): string {

  const old = was.replace('🟥', '').trim();
  return /^approved/i.test(outcome) ? `${old && `${old}; `}${who.trim()} ${on}` : was;

}

//
// Why a request is not approved; '' = it is. The index counts too: a release goes by its table, where an
// empty "Approved" column means not approved.
//
export function approvalGap(c: Candidate, index: string): string {

  const row = rowOf(index, pathOf(c)), state = stateOf(c.status);

  if (state === 'changed' || (row && Object.values(row).some((cell) => stateOf(cell) === 'changed'))) {

    return 'changed after it was approved';

  }

  if (state !== 'approved') {

    return shortStatus(c.status) || 'it has no status';

  }

  if (row?.status && stateOf(row.status) !== 'approved') {

    return `approved in its file, but “${shortStatus(row.status)}” in ${INDEX_FILE}`;

  }

  return row?.approved !== undefined && !row.approved.replace('🟥', '').trim() ? `approved, but ${INDEX_FILE} does not say by whom` : '';

}

// All Markdown files that can link to a request.
async function notesIn(ws: Folder, folder: string, released: string): Promise<string[]> {

  const inside = async (dir: string) => ['', ...await (await ws.folder(dir))?.topFolders() ?? []].map((d) => joinPath(dir, d));
  const dirs = [...new Set([...await inside(folder), ...await inside(released)])];
  return (await Promise.all(dirs.map(async (d) => (await ws.list(d)).filter((f) => /\.md$/i.test(f)).map((f) => joinPath(d, f))))).flat();

}

//
// What a change to a request does to all files. Nothing is written yet.
// @param folder   - the change candidates folder, in the root folder
// @param released - the folder with the released schemas: their release notes link to requests
//
export async function planEdit(ws: Folder, folder: string, released: string, c: Candidate, { to = c.folder, status, decision }: Edit): Promise<EditPlan> {

  const from = joinPath(folder, pathOf(c)), path = joinPath(folder, to, c.file), indexPath = joinPath(folder, INDEX_FILE), moves = to !== c.folder;
  const before = await ws.read(from), changes: TextChange[] = [], next = decision?.outcome ?? status;
  const after = (was: string) => (decision ? decidedStatus(was, decision.outcome) : statusAfter(was, status!));
  let row: RowChange = 'none', own = before;

  if (before !== c.text) {

    throw changedMeanwhile(from);

  }

  if (next) {

    own = setStatus(own, after);

  }

  if (decision) {

    own = withDecision(own, decisionLine(decision));

  }

  const files = moves ? await notesIn(ws, folder, released) : await ws.has(indexPath) ? [indexPath] : [];

  for (const file of files.filter((f) => f !== from)) {

    const text = await ws.read(file);
    let now = text;

    if (file === indexPath) {

      const cells = rowOf(text, pathOf(c));
      now = setCells(text, pathOf(c), { ...(next && { status: after(cells?.status ?? '') }), ...(decision && { approved: approvalAfter(cells?.approved ?? '', decision) }) });

    }

    now = moves ? relink(now, file, file, from, path) : now;

    if (file === indexPath && moves) {

      ({ text: now, row } = moveRow(now, `${to}/${c.file}`, to));

    }

    if (now !== text) {

      changes.push({ path: file, before: text, after: now });

    }

  }

  return { c, to, from, path, row, status: next ? statusChange(c, own) : null, text: { before, after: moves ? relink(own, from, path, from, path) : own }, changes };

}

// Copied first, so that it keeps its line endings.
async function copyTo(ws: Workspace, from: string, path: string, text: string): Promise<void> {

  await ws.copy(from, path);
  await ws.write(path, text);

}

//
// Writes everything that was planned.
// @returns the paths of all files that were changed, with the old and the new one of a file that moved
// @throws when something is not as it was planned, or cannot be written; nothing is changed then
//
export async function saveEdits(ws: Workspace, { moves, changes }: Pick<EditsPlan, 'moves' | 'changes'>): Promise<string[]> {

  for (const m of moves) {

    if (await ws.has(m.path)) {

      throw new Error(`${m.path} is there already. Nothing was moved.`);

    }

    if (await ws.read(m.from) !== m.before) {

      throw changedMeanwhile(m.from);

    }

  }

  const made: string[] = [], gone: Move[] = [];

  try {

    for (const m of moves) {

      made.push(m.path);
      await copyTo(ws, m.from, m.path, m.after);

    }

    await writeTexts(ws, changes);

  } catch (e) {

    await Promise.allSettled(made.map((path) => ws.remove(path)));
    throw e;

  }

  for (const m of moves) {

    try {

      await ws.remove(m.from);
      gone.push(m);

    } catch (e) {

      for (const g of gone) {

        await copyTo(ws, g.path, g.from, g.before);

      }

      await writeTexts(ws, changes.map((x) => ({ path: x.path, before: x.after, after: x.before })));
      await Promise.all(made.map((path) => ws.remove(path)));
      throw new Error(`${m.from} could not be removed: ${(e as Error).message}. Nothing was moved.`, { cause: e });

    }

  }

  return [...moves.flatMap((m) => [m.from, m.path]), ...changes.map((x) => x.path)];

}

// The same for one request.
export function saveEdit(ws: Workspace, { from, path, text, changes }: EditPlan): Promise<string[]> {

  const moves = from === path ? [] : [{ from, path, ...text }];
  return saveEdits(ws, { moves, changes: [...(moves.length ? [] : [{ path, ...text }]), ...changes].filter((x) => x.before !== x.after) });

}

//
// What changes to several requests do to all files together. Each is planned on top of the ones before
// it, as they share the index, and can link to each other. Nothing is written yet.
// @throws when one of them is no longer what it was
//
export async function planEdits(ws: Folder, folder: string, released: string, edits: { c: Candidate; edit: Edit }[]): Promise<EditsPlan> {

  for (const { c } of edits) {

    if (await ws.read(joinPath(folder, pathOf(c))) !== c.text) {

      throw changedMeanwhile(joinPath(folder, pathOf(c)));

    }

  }

  const files = new PlannedFiles(ws), plans: EditPlan[] = [];

  for (const { c, edit } of edits) {

    const now = parseCandidate(await files.read(joinPath(folder, pathOf(c))), c.folder, c.file);
    const plan = await planEdit(files, folder, released, now, edit);

    if (plan.from !== plan.path) {

      files.remove(plan.from);

    }

    files.write(plan.path, plan.text.after);
    plan.changes.forEach((x) => files.write(x.path, x.after));
    plans.push(plan);

  }

  const moved = plans.filter((p) => p.from !== p.path), others = files.written.filter((x) => !moved.some((p) => p.path === x.path));
  const changes = await Promise.all(others.map(async (x) => ({ path: x.path, before: await ws.read(x.path), after: x.text })));

  return {
    plans, changes: changes.filter((x) => x.before !== x.after),
    moves: await Promise.all(moved.map(async ({ from, path }) => ({ from, path, before: await ws.read(from), after: await files.read(path) }))),
  };

}

// ── The text of a request ──────────────────────────────────
// Why a text cannot be saved for a request; '' = it can.
export const textProblem = (c: Candidate, text: string) => (new RegExp(`^# +${c.id}\\b`, 'i').test(/^# .*$/m.exec(text)?.[0] ?? '') ? '' : `The title has to start with “# ${c.id}”.`);

//
// What changes in the row of the index when the title, the status or another fact in the text does.
// The index can say these in other words, so what did not change in the text stays as it is there.
//
export function cellsAfter(c: Candidate, text: string, index: string): Record<string, string> {

  const now = parseCandidate(text, c.folder, c.file), row = rowOf(index, pathOf(c)) ?? {};
  const facts = [['status', c.status, now.status], ['priority', c.priority, now.priority], ['breaking?', c.breaking, now.breaking], ['change', c.title, now.title]];
  return Object.fromEntries(facts.flatMap(([name, was, next]) => (next && next !== was && row[name] !== undefined && row[name] !== next && (name !== 'change' || row[name].replace(/\\\|/g, '|') === was) ? [[name, next]] : [])));

}

//
// Saves the text a person wrote, and what that changes in the index.
// @param c - the request as it was when the person started
// @returns the paths of the files that were changed
// @throws when a file is no longer what it was, or cannot be written; nothing is changed then
//
export async function saveText(ws: Workspace, folder: string, c: Candidate, text: string): Promise<string[]> {

  const indexPath = joinPath(folder, INDEX_FILE), index = await ws.has(indexPath) ? await ws.read(indexPath) : '';
  const changes = [
    { path: joinPath(folder, pathOf(c)), before: c.text, after: `${text.trimEnd()}\n` },
    { path: indexPath, before: index, after: setCells(index, pathOf(c), cellsAfter(c, text, index)) },
  ].filter((x) => x.before !== x.after);

  await writeTexts(ws, changes);
  return changes.map((x) => x.path);

}

// ── A new request ──────────────────────────────────────────
//
// The next free number. A number in the index counts too, as its file can be on another branch.
//
export function nextId(ids: string[], index: string): string {

  const used = [...ids, ...[...index.matchAll(/\bSCR-\d+/gi)].map((m) => m[0])].map((id) => Number(id.slice(4)));
  return `SCR-${String(Math.max(0, ...used) + 1).padStart(3, '0')}`;

}

//
// The numbers that are in use in a change candidates folder. Each number is used once for all schemas,
// so that “SCR-012” means one request in a meeting or an email.
//
export async function idsIn(ws: Workspace, folder: string): Promise<string[]> {

  const dir = await ws.folder(folder);

  if (!dir) {

    return [];

  }

  const files = (await Promise.all((await dir.topFolders()).map((d) => dir.list(d)))).flat(), index = await dir.has(INDEX_FILE) ? await dir.read(INDEX_FILE) : '';
  return [...files, ...[...index.matchAll(/\bSCR-\d+/gi)].map((m) => m[0])].flatMap((f) => /^SCR-\d+/i.exec(f)?.[0].toUpperCase() ?? []);

}

// What else is needed for a request of a schema that is not the only one with requests.
export interface Beside {
  folders?:  string[];             // the change candidates folders of the other schemas
  first?:    string;               // the index to start with when there is none
  template?: string;               // the index with the template, when this one has none
}

//
// Makes the file of a new request, and its row in the index.
// @returns the paths of the files that were written
// @throws when its number is taken in the meantime, or a file cannot be written; nothing is left then
//
export async function saveNew(ws: Workspace, folder: string, r: NewRequest, { folders = [], first = '', template = '' }: Beside = {}): Promise<string[]> {

  const indexPath = joinPath(folder, INDEX_FILE);
  const inside = async (dir: string) => (await Promise.all((await (await ws.folder(dir))?.topFolders() ?? []).map((d) => ws.list(joinPath(dir, d))))).flat();
  const taken = (await Promise.all([folder, ...folders].map(inside))).flat().find((f) => new RegExp(`^${r.id}\\b`, 'i').test(f));

  if (taken) {

    throw new Error(`${r.id} is taken in the meantime, by ${taken}. Nothing was made. Close this window and try again.`);

  }

  const file = fileFor(r), path = joinPath(folder, r.folder, file), there = await ws.has(indexPath), index = there ? await ws.read(indexPath) : first;
  const { text } = addRow(index, r.folder, { id: `[${r.id}](${r.folder}/${file})`, change: r.title.trim(), 'breaking?': r.breaking, priority: r.priority, status: r.question ? 'Question' : 'Proposed' });

  try {

    await ws.write(path, newText(templateIn(`${index}\n${template}`), r));

    if (there) {

      await writeTexts(ws, text === index ? [] : [{ path: indexPath, before: index, after: text }]);

    } else if (text) {

      await ws.write(indexPath, text);

    }

  } catch (e) {

    await ws.remove(path).catch(() => undefined);
    throw e;

  }

  return there ? text === index ? [path] : [path, indexPath] : text ? [path, indexPath] : [path];

}
