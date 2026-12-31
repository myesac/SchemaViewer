// ----------------------------------------------------------------------------------
//  Name:    candidate-marks.ts
//  Author:  Mark Casey
//
//  Purpose: The ticks beside the change requests: which are applied, who says so (the check or the
//           user), and which have to be checked again. Kept in this browser.
//
//  Exported API:
//   • Mark, Marks                  → types
//   • markKey()                    → string
//   • loadMarks(), saveMarks()     → Marks, void
//   • toCheck()                    → boolean
//   • checked(), byHand()          → Mark
//   • reviewText()                 → string
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { Finding, Verdict } from './candidate-check';
import type { Candidate } from './candidates';
import type { Seg } from './schema-model';
import { isObj } from './schema-model';
import { count } from './text';

// ── Types ──────────────────────────────────────────────────
export interface Mark {
  done:     boolean;
  by:       'check' | 'hand';
  at:       number;                // when it was ticked or checked
  verdict?: Verdict;               // what the check found last; none = never checked
  why:      string[];
  places:   Seg[][];
}

export type Marks = Record<string, Mark>;

// ── Constants ──────────────────────────────────────────────
const KEY = 'schema-explorer.candidates.v1';

// ── Load and save ──────────────────────────────────────────
// A request that moves to another version is a new one, as it has to be in another schema.
export const markKey = (c: Pick<Candidate, 'folder' | 'id'>) => `${c.folder}/${c.id}`;

function loadAll(): Record<string, unknown> {

  try {

    const all: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return isObj(all) ? all : {};

  } catch {

    return {};

  }

}

const isMark = (m: unknown): m is Mark => isObj(m) && typeof m.done === 'boolean' && typeof m.at === 'number' && Array.isArray(m.why) && Array.isArray(m.places);

//
// @param place - the folders the ticks are about, so that other folders start without ticks
//
export function loadMarks(place: string): Marks {

  const all = loadAll(), marks = Object.hasOwn(all, place) ? all[place] : null;
  return isObj(marks) ? Object.fromEntries(Object.entries(marks).filter((e): e is [string, Mark] => isMark(e[1]))) : {};

}

// Only what has to be remembered: the rest is found again at the next visit.
export function saveMarks(place: string, marks: Marks): void {

  try {

    const kept = Object.fromEntries(Object.entries(marks).filter(([, m]) => m.done || m.by === 'hand'));
    localStorage.setItem(KEY, JSON.stringify({ ...loadAll(), [place]: kept }));

  } catch { /* storage is full or blocked: it is just not remembered */ }

}

// ── Checking ───────────────────────────────────────────────
//
// Completed requests, and those the user decided on, are left alone until a full review.
//
export const toCheck = (m: Mark | undefined, full: boolean) => full || !m || (!m.done && m.by === 'check');

//
// The mark after a check. What the user decided stays, with what the check found beside it.
//
export function checked(old: Mark | undefined, { verdict, why, places }: Finding, at: number): Mark {

  return old?.by === 'hand' ? { ...old, verdict, why, places } : { done: verdict === 'applied', by: 'check', at, verdict, why, places };

}

export const byHand = (old: Mark | undefined, done: boolean, at: number): Mark => ({ why: [], places: [], ...old, done, by: 'hand', at });

// ── The result of a full review ────────────────────────────
//
// @param ids - of the requests that were checked, by key
//
export function reviewText(ids: Map<string, string>, before: Marks, after: Marks): string {

  const those = (test: (old: Mark | undefined, now: Mark) => boolean) => [...ids].filter(([k]) => after[k] && test(before[k], after[k])).map(([, id]) => id).join(', ');
  const added = those((old, now) => now.by === 'check' && now.done && !old?.done);
  const gone = those((old, now) => now.by === 'check' && !now.done && !!old?.done);
  const doubt = those((_, now) => now.by === 'hand' && now.done !== (now.verdict === 'applied'));

  return [
    `Full review: ${count(ids.size, 'request')} checked.`,
    added && `Now applied: ${added}.`,
    gone && `No longer named in the schema: ${gone}.`,
    doubt && `Your own tick differs from what was found: ${doubt}.`,
    !added && !gone && !doubt && 'Nothing has changed.',
  ].filter(Boolean).join(' ');

}
