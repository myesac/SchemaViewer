// ----------------------------------------------------------------------------------
//  Name:    find-entries.ts
//  Author:  Mark Casey
//
//  Purpose: Finds what a schema describes at any depth in a JSON document, by the names of its
//           properties: the whole document, an item of a list, or something like
//           {"ACA": {"Definitions": {"ACA-Main": {…}}}}.
//
//  Exported API:
//   • Found                        → interface
//   • propertyNames()              → string[]
//   • findAlike()                  → Found[]
//   • isRelease()                  → boolean
//   • withoutReleases()            → Found[]
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { isObj, type Obj } from './schema-model';

// ── Types ──────────────────────────────────────────────────
export interface Found { path: string[]; value: Obj }

// ── Constants ──────────────────────────────────────────────
// How much of the names of two objects has to be the same to call them alike.
const ALIKE = 0.5;
const MAX_DEPTH = 10;
const RELEASES = /^releases$/i;

// ── Finding ────────────────────────────────────────────────
// The properties at the top of a schema.
export const propertyNames = (schema: unknown): string[] => (isObj(schema) && isObj(schema.properties) ? Object.keys(schema.properties) : []);

//
// Every object that looks like one of the shapes. Nothing is looked for inside such an object. What stands
// beside them counts as well when most of its neighbours do: an entry with many mistakes is still an entry.
// @param shapes - the names of the properties, for each schema
//
export function findAlike(value: unknown, shapes: string[][]): Found[] {

  const out: Found[] = [], wanted = shapes.filter((s) => s.length).map((s) => new Set(s));

  const fits = (o: Obj) => {

    const keys = Object.keys(o);
    return wanted.some((names) => {

      // Much smaller or larger objects cannot be alike, which saves most of the work in a large file.
      if (keys.length < names.size * ALIKE || keys.length * ALIKE > names.size) {

        return false;

      }

      const shared = keys.filter((k) => names.has(k)).length;
      return shared / (names.size + keys.length - shared) >= ALIKE;

    });

  };

  const walk = (v: unknown, path: string[]) => {

    if (typeof v !== 'object' || v === null || path.length >= MAX_DEPTH) {

      return;

    }

    const inside = Object.entries(v).filter(([, x]) => typeof x === 'object' && x !== null), alike = inside.map(([, x]) => isObj(x) && fits(x));
    const most = alike.filter(Boolean).length > inside.length / 2;

    inside.forEach(([k, x], i) => {

      if (alike[i] || (most && isObj(x))) {

        out.push({ path: [...path, k], value: x as Obj });

      } else {

        walk(x, [...path, k]);

      }

    });

  };

  if (isObj(value) && fits(value)) {

    return [{ path: [], value }];

  }

  walk(value, []);
  return out;

}

// ── Releases ───────────────────────────────────────────────
// Whether it was published, so that it stays as it is.
export const isRelease = ({ path, value }: Found) => Object.hasOwn(value, 'release_version') || path.some((k) => RELEASES.test(k));

// Releases count only when there is nothing else.
export function withoutReleases(found: Found[]): Found[] {

  const live = found.filter((f) => !isRelease(f));
  return live.length ? live : found;

}
