// ----------------------------------------------------------------------------------
//  Name:    form-places.ts
//  Author:  Mark Casey
//
//  Purpose: Where the errors belong in the form, so it can open the right sections and show
//           only the fields with errors. Places are JSON Pointers.
//
//  Exported API:
//   • Places                       → interface
//   • placeOfProblem()             → string
//   • placesAbove()                → string[]
//   • placesOf()                   → Places
//   • renumber()                   → string | null
//   • nameOf()                     → string
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { decodePointer, encodePointer } from './json-paths';
import { isObj } from './schema-model';
import type { Problem } from './validator';

// ── Types ──────────────────────────────────────────────────
export interface Places {
  messages: Map<string, string[]>;     // the errors of the field itself
  counts:   Map<string, number>;       // the errors in the field and everything inside it
  about:    Map<string, string[]>;     // for an object: its properties that are missing or not allowed
}

// ── Errors ─────────────────────────────────────────────────
//
// An error about a property belongs to that property, not to the object around it. In an entry of a
// list, places start at the entry.
//
export function placeOfProblem({ path, within, about }: Problem): string {

  return encodePointer([...decodePointer(within ?? path), ...(about === undefined ? [] : [about])]);

}

//
// @returns {string[]} - the document, then every place on the way, then the place itself
//
export function placesAbove(place: string): string[] {

  const segs = decodePointer(place);
  return ['', ...segs.map((_, i) => encodePointer(segs.slice(0, i + 1)))];

}

export function placesOf(problems: Problem[]): Places {

  const messages = new Map<string, string[]>(), counts = new Map<string, number>(), about = new Map<string, string[]>();

  for (const p of problems) {

    const place = placeOfProblem(p);
    messages.set(place, [...(messages.get(place) ?? []), p.message]);

    if (p.about !== undefined) {

      const key = placesAbove(place).at(-2)!, names = about.get(key) ?? [];
      about.set(key, names.includes(p.about) ? names : [...names, p.about]);

    }

    for (const key of placesAbove(place)) {

      counts.set(key, (counts.get(key) ?? 0) + 1);

    }

  }

  return { messages, counts, about };

}

// ── Lists ──────────────────────────────────────────────────
//
// Follows a place when the items of a list move.
// @param to - the new number of an item; null when it is removed
// @returns {string | null} - null when the place is gone
//
export function renumber(place: string, list: string, to: (i: number) => number | null): string | null {

  if (!place.startsWith(`${list}/`)) {

    return place;

  }

  const [item, ...rest] = place.slice(list.length + 1).split('/');
  const n = to(Number(item));
  return n === null ? null : [list, n, ...rest].join('/');

}

const NAMES = ['name', 'title', 'label', 'id', 'key', 'code', 'icao', 'version', 'type'];

//
// What to call an item of a list while it is closed.
//
export function nameOf(v: unknown): string {

  if (!isObj(v)) {

    return '';

  }

  const usable = (x: unknown) => (typeof x === 'string' && x.trim() !== '') || typeof x === 'number';
  const known = NAMES.map((n) => v[n]).find(usable);
  return String(known ?? Object.values(v).find(usable) ?? '');

}
