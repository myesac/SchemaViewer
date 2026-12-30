// ----------------------------------------------------------------------------------
//  Name:    problem-groups.ts
//  Author:  Mark Casey
//
//  Purpose: Groups data errors that have the same cause, such as a property missing
//           from many entries, so the cause is listed once.
//
//  Exported API:
//   • groupProblems()              → ProblemGroup[]
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { Problem } from './validator';

// ── Types ──────────────────────────────────────────────────
export interface ProblemGroup {
  key:      string;
  message:  string;
  where:    string;                // the place inside an entry, e.g. "risks[].category"; '' = the entry itself
  names:    string[];              // the entries that have it, without repeats
  problems: Problem[];
}

// ── Grouping ───────────────────────────────────────────────
//
// A pointer for people, the same for every array item: /risks/3/category → risks[].category
//
function placeOf(pointer: string): string {

  return pointer.split('/').slice(1).map((s) => s.replace(/~1/g, '/').replace(/~0/g, '~'))
    .reduce((out, s) => (/^\d+$/.test(s) ? `${out}[]` : out ? `${out}.${s}` : s), '');

}

//
// @returns {ProblemGroup[]} - the most common cause first; equal ones in document order
//
export function groupProblems(problems: Problem[]): ProblemGroup[] {

  const groups = new Map<string, ProblemGroup & { seen: Set<string> }>();

  for (const p of problems) {

    const where = placeOf(p.within ?? p.path);
    const key = JSON.stringify([p.message, where]);
    let g = groups.get(key);

    if (!g) {

      groups.set(key, g = { key, message: p.message, where, names: [], problems: [], seen: new Set() });

    }

    g.problems.push(p);

    if (p.entry && !g.seen.has(p.entry)) {

      g.seen.add(p.entry); g.names.push(p.entry);

    }

  }

  return [...groups.values()].map(({ seen: _, ...g }) => g).sort((a, b) => b.problems.length - a.problems.length);

}
