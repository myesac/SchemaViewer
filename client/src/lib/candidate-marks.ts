// ----------------------------------------------------------------------------------
//  Name:    candidate-marks.ts
//  Author:  Mark Casey
//
//  Purpose: The ticks beside the change requests: which are applied, and who says so (the check or a
//           person). They are in a file beside the requests, so that everyone who uses the
//           repository has the same ones.
//
//           What the check finds is written without a date or a name: two people who check the same
//           schema then write the same lines, and git has nothing to merge.
//
//  Exported API:
//   • Mark, Marks                  → types
//   • markKey()                    → string
//   • readTicks()                  → Promise<Marks | null>
//   • changeTicks()                → Promise<{ marks, written }>
//   • browserMarks(), forgetBrowserMarks() → Marks, void
//   • toCheck()                    → boolean
//   • checked(), byHand()          → Mark | undefined
//   • reviewText()                 → string
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { Finding } from './candidate-check';
import type { Candidate } from './candidates';
import { TICKS_FORMAT } from './config';
import { isObj } from './schema-model';
import { count } from './text';
import type { Workspace } from './workspace';

// ── Types ──────────────────────────────────────────────────
export interface Mark {
  done: boolean;
  by?:  string;                    // who decided it; none = the check found it in the schema
  on?:  string;                    // when that was, as yyyy-mm-dd
}

export type Marks = Record<string, Mark>;

// ── Constants ──────────────────────────────────────────────
// Where the ticks were before they were shared.
const OLD_KEY = 'schema-explorer.candidates.v1';

// ── Keys ───────────────────────────────────────────────────
// A request that moves to another version is a new one, as it has to be in another schema.
export const markKey = (c: Pick<Candidate, 'folder' | 'id'>) => `${c.folder}/${c.id}`;

// ── The file ───────────────────────────────────────────────
// Only ticks, and what a person decided: the rest is checked again at every visit.
const marksOf = (value: unknown): Marks => Object.fromEntries(Object.entries(isObj(value) ? value : {}).flatMap(([k, m]): [string, Mark][] => {

  if (!isObj(m) || typeof m.done !== 'boolean') {

    return [];

  }

  const by = typeof m.by === 'string' && m.by ? m.by : undefined;
  return m.done || by ? [[k, { done: m.done, ...(by && { by }), ...(typeof m.on === 'string' && { on: m.on }) }]] : [];

}));

// One line for each request, in a fixed order, so that git can merge the work of two people.
function ticksText(marks: Marks): string {

  const line = (o: object) => `{ ${Object.entries(o).map(([k, v]) => `${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(', ')} }`;
  const rows = Object.entries(marks).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true })).map(([k, m]) => `    ${JSON.stringify(k)}: ${line(m)}`);
  return `{\n  "format": "${TICKS_FORMAT}",\n  "version": 1,\n  "applied": {\n${rows.join(',\n')}\n  }\n}\n`;

}

//
// @returns null when there is no such file yet
// @throws if it cannot be read, e.g. after a merge that went wrong: it must not be replaced then
//
export async function readTicks(ws: Workspace, path: string): Promise<Marks | null> {

  if (!await ws.has(path)) {

    return null;

  }

  let value: unknown;

  try {

    value = JSON.parse(await ws.read(path));

  } catch (e) {

    throw new Error(`The ticks in ${path} cannot be read, so they are not changed. Correct the file first. ${(e as Error).message}`, { cause: e });

  }

  if (!isObj(value) || value.format !== TICKS_FORMAT) {

    throw new Error(`${path} is not a file with ticks, so it is not changed. Give it another name first.`);

  }

  return marksOf(value.applied);

}

// The change that is being saved. Two quick clicks have to follow each other.
let saving: Promise<unknown> = Promise.resolve();

//
// Changes the ticks in the file as it is now, so that what others did in the meantime is kept.
// @param change - gets the ticks in the file; null = there is no file yet
// @returns all ticks after the change, and whether the file had to be written
//
export async function changeTicks(ws: Workspace, path: string, change: (now: Marks | null) => Record<string, Mark | undefined>): Promise<{ marks: Marks; written: boolean }> {

  const save = async () => {

    const now = await readTicks(ws, path), marks = marksOf(change(now)), text = ticksText(marks);
    const written = now ? text !== ticksText(now) : Object.keys(marks).length > 0;

    if (written) {

      await ws.write(path, text);

    }

    return { marks, written };

  };

  const mine = saving.then(save, save);
  saving = mine;
  return mine;

}

// ── The ticks from before they were shared ─────────────────
function inBrowser(): Record<string, unknown> {

  try {

    const all: unknown = JSON.parse(localStorage.getItem(OLD_KEY) ?? '{}');
    return isObj(all) ? all : {};

  } catch {

    return {};

  }

}

//
// @param place - the folders the ticks are about
//
export function browserMarks(place: string): Marks {

  const all = inBrowser(), old = Object.hasOwn(all, place) ? all[place] : null;
  return marksOf(Object.fromEntries(Object.entries(isObj(old) ? old : {}).map(([k, m]) => [k, isObj(m) && m.by === 'check' ? { done: m.done } : m])));

}

export function forgetBrowserMarks(place: string): void {

  const all = inBrowser();

  if (Object.hasOwn(all, place)) {

    delete all[place];
    localStorage.setItem(OLD_KEY, JSON.stringify(all));

  }

}

// ── Checking ───────────────────────────────────────────────
//
// Completed requests, and those a person decided on, are left alone until a full review.
//
export const toCheck = (m: Mark | undefined, full: boolean) => full || !m || (!m.done && !m.by);

//
// The mark after a check; none = not applied. What a person decided stays.
// @param draft - it was checked against a draft, which can still change: no tick before the release
//
export function checked(old: Mark | undefined, finding: Finding, draft: boolean): Mark | undefined {

  return old?.by ? old : found(finding, draft) ? { done: true } : undefined;

}

const found = ({ verdict }: Finding, draft: boolean) => verdict === 'applied' && !draft;

//
// The mark after a click. Back to what the check says, it is no decision of a person any more.
//
export function byHand(done: boolean, name: string, on: string, finding: Finding | undefined, draft: boolean): Mark | undefined {

  return finding && done === found(finding, draft) ? checked(undefined, finding, draft) : { done, by: name.trim() || 'hand', on };

}

// ── The result of a full review ────────────────────────────
//
// @param ids - of the requests that were checked, by key
//
export function reviewText(ids: Map<string, string>, before: Marks, after: Marks, findings: Record<string, Finding>): string {

  const those = (test: (key: string, old: Mark | undefined, now: Mark | undefined) => boolean) => [...ids].filter(([k]) => test(k, before[k], after[k])).map(([, id]) => id).join(', ');
  const added = those((_, old, now) => !now?.by && !!now?.done && !old?.done);
  const gone = those((_, old, now) => !now?.by && !now?.done && !!old?.done);
  const doubt = those((k, _, now) => !!now?.by && now.done !== (findings[k]?.verdict === 'applied'));

  return [
    `Full review: ${count(ids.size, 'request')} checked.`,
    added && `Now applied: ${added}.`,
    gone && `No longer named in the schema: ${gone}.`,
    doubt && `A tick by hand differs from what was found: ${doubt}.`,
    !added && !gone && !doubt && 'Nothing has changed.',
  ].filter(Boolean).join(' ');

}
