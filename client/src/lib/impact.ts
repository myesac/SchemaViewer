// ----------------------------------------------------------------------------------
//  Name:    impact.ts
//  Author:  Mark Casey
//
//  Purpose: What another version of a schema does to the data there is: finds every definition in the
//           data files, checks each with the version it names and with the other one, and compares.
//           Nothing is converted or changed.
//
//  Exported API:
//   • VersionSchema, ImpactJob     → interfaces
//   • Definition, findDefinitions() → interface, Definition[]
//   • leftOut()                    → (airline) => boolean
//   • Checked, ImpactCause, Impact → interfaces
//   • checkImpact()                → Promise<Impact>
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { SchemaToCheck } from './airline-files';
import type { DataFile } from './check-files';
import { schemaTrouble } from './check-files';
import { compareResults, groupRows, rowsOf, type ResultRow } from './compare-results';
import { isVersion, versionBefore } from './registry';
import { isObj, type Obj } from './schema-model';
import { fileName } from './text';
import { parseJson, validateAll } from './validator';

// ── Types ──────────────────────────────────────────────────
export interface VersionSchema extends SchemaToCheck { version: string }

export interface ImpactJob {
  files:  DataFile[];
  target: VersionSchema;               // the version to look at
  others: VersionSchema[];             // the released versions, to check the data as it is now
  skip:   string;                      // the airlines to leave out, e.g. "ZZ*, VIA"
}

export interface Definition {
  file:    string;
  name:    string;
  airline: string;                     // its code; '' = not known
  says:    string;                     // the version it names; '' = none
  release: boolean;                    // it was published, so it stays as it is
  value:   Obj;
}

export interface Checked {
  name:    string;
  airline: string;
  file:    string;
  says:    string;
  with:    string;                     // the version it was compared with; '' = it is on the new one already
  before:  number;                     // errors with that version
  after:   number;                     // errors with the new one
  fresh:   number;                     // those that it does not have now
}

export interface ImpactCause { message: string; where: string; names: string[]; errors: number }

export interface Impact {
  checked:  Checked[];
  causes:   ImpactCause[];             // of the new errors, the one in most definitions first
  releases: number;                    // how many were left out because they are published
  skipped:  number;                    // and because of their airline
  unread:   string[];                  // files that are not valid JSON
}

// ── Constants ──────────────────────────────────────────────
// How much of the names of two objects has to be the same to call them alike.
const ALIKE = 0.5;
const MAX_DEPTH = 10;
const RELEASES = /^releases$/i;
const VERSION_KEY = /schema_version$/i;
const ITEM = /^item \d+$/;              // what an item of a list is called
const PART = '\u0000';

// ── Finding definitions ────────────────────────────────────
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

//
// Every object in a file that looks like what the schemas describe, however deep it is: the whole file,
// an item of a list, or something like {"ACA": {"Definitions": {"ACA-Main": {…}}}}.
// @param shapes - the properties at the top of each schema
//
export function findDefinitions(value: unknown, file: string, shapes: string[][]): Definition[] {

  const out: Definition[] = [], folders = file.split('/').slice(0, -1);

  const fits = (o: Obj) => {

    const keys = Object.keys(o);
    return shapes.some((wanted) => {

      const shared = wanted.filter((k) => Object.hasOwn(o, k)).length;
      return shared > 0 && shared / (wanted.length + keys.length - shared) >= ALIKE;

    });

  };

  // The tool that stores the definitions adds things of its own, such as "_assets", which no schema knows.
  const ownPart = (o: Obj): Obj => Object.fromEntries(Object.entries(o).filter(([k]) => !k.startsWith('_')));

  const walk = (v: unknown, path: string[]) => {

    if (Array.isArray(v) && path.length < MAX_DEPTH) {

      v.forEach((x, i) => walk(x, [...path, `item ${i + 1}`]));

    } else if (isObj(v) && fits(v)) {

      const key = path.at(-1) ?? fileName(file).replace(/\.json$/i, '');
      out.push({
        file, value: ownPart(v), name: text(v.definition_name) || (ITEM.test(key) ? text(v.airline_id) || key : key),
        airline: text(v.airline_id) || text(v.icao) || (ITEM.test(path[0] ?? key) ? '' : (path[0] ?? key).split(/[-_ ]/)[0]),
        says: Object.entries(v).map(([k, x]) => (VERSION_KEY.test(k) ? text(x) : '')).find(isVersion) ?? '',
        release: Object.hasOwn(v, 'release_version') || [...folders, ...path].some((x) => RELEASES.test(x)),
      });

    } else if (isObj(v) && path.length < MAX_DEPTH) {

      Object.entries(v).forEach(([k, x]) => walk(x, [...path, k]));

    }

  };

  walk(value, []);
  return out;

}

// For "ZZ*, VIA": whether an airline is one of these. Upper and lower case are the same.
export function leftOut(skip: string): (airline: string) => boolean {

  const rules = skip.toUpperCase().split(/[\s,;]+/).filter(Boolean);
  return (airline) => rules.some((r) => (r.endsWith('*') ? airline.toUpperCase().startsWith(r.slice(0, -1)) : airline.toUpperCase() === r));

}

// ── Checking ───────────────────────────────────────────────
const shapeOf = (s: SchemaToCheck) => {

  const { value } = parseJson(s.text);
  return isObj(value) && isObj(value.properties) ? Object.keys(value.properties) : [];

};

//
// @throws when the new version cannot be used
//
export async function checkImpact({ files, target, others, skip }: ImpactJob, onProgress?: (done: number) => void): Promise<Impact> {

  const shapes = [target, ...others].map(shapeOf), unread: string[] = [], isLeftOut = leftOut(skip);

  const found = files.flatMap(({ path, text: content }) => {

    const r = parseJson(content);

    if (r.errors.length && content.trim()) {

      unread.push(path);

    }

    return r.errors.length ? [] : findDefinitions(r.value, path, shapes);

  });

  const live = found.filter((d) => !d.release), use = live.filter((d) => !isLeftOut(d.airline));
  const usable = new Map(others.filter((s) => s.version !== target.version).map((s) => [s.version, s]));
  let done = 0;

  // All definitions with one schema, as preparing it takes longest. null = the schema cannot be used.
  const check = async (s: VersionSchema, list: Definition[]): Promise<Map<Definition, ResultRow[]> | null> => {

    const out = new Map<Definition, ResultRow[]>();

    for (const d of list) {

      onProgress?.(done++);
      await new Promise((r) => setTimeout(r));
      const r = validateAll(s.text, JSON.stringify(d.value), s.draft, s.externals, s.baseUri, '', Infinity);

      if (!r.schemaUsable) {

        if (s === target) {

          throw new Error(schemaTrouble(r));

        }

        return null;

      }

      // The file is part of the name here, as two files can have a definition with the same name.
      out.set(d, rowsOf(r.dataProblems).map((x) => ({ file: d.file, entry: d.name, place: x.place, message: x.message })));

    }

    return out;

  };

  const after = (await check(target, use))!, before = new Map<Definition, ResultRow[]>(), withOf = new Map<Definition, string>();

  // The version a definition names; else, or when there is no schema for that, the one before the new one.
  for (let todo = use.filter((d) => d.says !== target.version); todo.length;) {

    const fallback = versionBefore([...usable.keys()], target.version), versionOf = (d: Definition) => (usable.has(d.says) ? d.says : fallback);
    const version = versionOf(todo[0]), schema = usable.get(version);

    if (!schema) {

      break;

    }

    const list = todo.filter((d) => versionOf(d) === version), rows = await check(schema, list);

    if (rows) {

      list.forEach((d) => {

        before.set(d, rows.get(d)!); withOf.set(d, version);

      });
      todo = todo.filter((d) => !list.includes(d));

    } else {

      usable.delete(version);

    }

  }

  const fresh: ResultRow[] = [], checked = use.map((d): Checked => {

    const was = before.get(d), now = after.get(d)!, added = was ? compareResults(was, now).fresh : [];
    fresh.push(...added);
    return { name: d.name, airline: d.airline, file: d.file, says: d.says, with: withOf.get(d) ?? '', before: was?.length ?? now.length, after: now.length, fresh: added.length };

  });

  const causes = groupRows(fresh).map((g): ImpactCause => ({ message: g.message, where: g.where, errors: g.rows.length, names: [...new Set(g.rows.map((r) => `${r.entry}${PART}${r.file}`))].map((n) => n.split(PART)[0]) }));
  return { checked, causes: causes.sort((a, b) => b.names.length - a.names.length || b.errors - a.errors), releases: found.length - live.length, skipped: live.length - use.length, unread };

}
