// ----------------------------------------------------------------------------------
//  Name:    people-table.ts
//  Author:  Mark Casey
//
//  Purpose: The subscribers of all schemas as one table: a row for each person, and which schemas they
//           follow. Each schema keeps its own list in the catalog. A person is known by their email
//           address, in capitals or not.
//
//  Exported API:
//   • Person                       → interface
//   • peopleOf()                   → Person[]
//   • follow()                     → Catalog
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { Catalog, Subscriber } from './registry';

// ── Types ──────────────────────────────────────────────────
export interface Person {
  key:     string;                 // the address in lower case
  name:    string;
  email:   string;
  follows: Set<number>;            // places in catalog.schemas
}

// ── The table ──────────────────────────────────────────────
const keyOf = (s: Pick<Subscriber, 'email'>) => s.email.trim().toLowerCase();

//
// Everyone who follows a schema, by name. Someone without an address is left out: their row is only in
// the list of the schema, where it is shown as a mistake.
//
export function peopleOf(catalog: Catalog): Person[] {

  const all = new Map<string, Person>();

  catalog.schemas.forEach((schema, i) => schema.subscribers.forEach((s) => {

    const key = keyOf(s);

    if (!key) {

      return;

    }

    const person = all.get(key) ?? { key, name: s.name, email: s.email.trim(), follows: new Set<number>() };
    person.name ||= s.name; person.follows.add(i);
    all.set(key, person);

  }));

  return [...all.values()].sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email));

}

const inLists = (catalog: Catalog, change: (list: Subscriber[], i: number) => Subscriber[]): Catalog => ({ ...catalog, schemas: catalog.schemas.map((s, i) => {

  const subscribers = change(s.subscribers, i);
  return subscribers === s.subscribers ? s : { ...s, subscribers };

}) });

//
// Adds a person to the list of a schema, or takes them out of it.
//
export function follow(catalog: Catalog, person: Pick<Person, 'name' | 'email'>, at: number, on: boolean): Catalog {

  const key = keyOf(person);
  return inLists(catalog, (list, i) => {

    const there = list.some((s) => keyOf(s) === key);
    return i !== at || there === on ? list : on ? [...list, { name: person.name, email: person.email }] : list.filter((s) => keyOf(s) !== key);

  });

}
