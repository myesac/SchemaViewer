// ----------------------------------------------------------------------------------
//  Name:    lost-subscribers.ts
//  Author:  Mark Casey
//
//  Purpose: Finds the schemas that lose many subscribers with a change to the registry, so that the app
//           can ask before they are gone: nobody would tell them about a new version any more.
//
//  Exported API:
//   • Lost                         → interface
//   • manyLost()                   → Lost[]
//   • lostKey()                    → string
//   • withThem()                   → Subscriber[]
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { Catalog, Subscriber } from './registry';

// ── Types ──────────────────────────────────────────────────
export interface Lost {
  schema: string;                      // its id, after the change
  title:  string;
  all:    Subscriber[];                // before the change
  people: Subscriber[];                // those who are not in it any more
}

// ── Constants ──────────────────────────────────────────────
// This many is unusual enough to ask; so is everyone, unless that is one person.
const MANY = 3;

// ── Comparing ──────────────────────────────────────────────
const emailOf = (s: Subscriber) => s.email.trim().toLowerCase();
const nameOf = (s: Subscriber) => s.name.trim().toLowerCase();

// Someone whose address was corrected is still there, by name.
function lostFrom(before: Subscriber[], after: Subscriber[]): Subscriber[] {

  const emails = new Set(after.map(emailOf)), old = new Set(before.map(emailOf));
  const names = new Set(after.filter((s) => !old.has(emailOf(s))).map(nameOf).filter(Boolean));
  return before.filter((s) => !emails.has(emailOf(s)) && !names.has(nameOf(s)));

}

//
// A schema that is taken out of the catalog does not count, as the app asks about that by itself.
//
export function manyLost(before: Catalog, after: Catalog): Lost[] {

  return before.schemas.flatMap((old): Lost[] => {

    const now = after.schemas.find((s) => s.id === old.id) ?? after.schemas.find((s) => !!s.source_path && s.source_path === old.source_path);
    const people = now ? lostFrom(old.subscribers, now.subscribers) : [];
    const many = people.length >= MANY || (people.length > 1 && people.length === old.subscribers.length);
    return now && many ? [{ schema: now.id, title: now.title || now.id, all: old.subscribers, people }] : [];

  });

}

// Differs when other people are lost, so that an OK is only for those it was given for.
export const lostKey = (lost: Lost[]) => JSON.stringify(lost.map((l) => [l.schema, ...l.people.map(emailOf)]));

//
// The list with those who were lost back where they were.
//
export function withThem(now: Subscriber[], { all, people }: Pick<Lost, 'all' | 'people'>): Subscriber[] {

  const out = [...now];
  all.forEach((s, i) => people.includes(s) && out.splice(i, 0, s));
  return out;

}
