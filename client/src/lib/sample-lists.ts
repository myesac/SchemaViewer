// ----------------------------------------------------------------------------------
//  Name:    sample-lists.ts
//  Author:  Mark Casey
//
//  Purpose: Finds the lists inside a JSON document (arrays, and objects of similar
//           entries keyed by a code or name) and names their entries, so a schema can
//           be generated from, or checked against, every entry of a list.
//
//  Exported API:
//   • SampleList                   → interface
//   • ListEntry                    → interface
//   • findSampleLists()            → SampleList[]
//   • listEntries()                → ListEntry[]
//   • withAlike()                  → SampleList[]
//   • guessList()                  → string
//   • listFor()                    → string
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { findAlike, propertyNames, withoutReleases } from './find-entries';
import { isObj, type Obj } from './schema-model';

// ── Types ──────────────────────────────────────────────────

// An array, or an object of similar entries, that can be used as the list of samples.
export interface SampleList {
  id:      string;               // the path to the entries, or the names of their properties, as JSON; see listEntries()
  label:   string;
  samples: unknown[];
  spread?: { all: Set<unknown>; releases: number };      // entries at any depth: also those left out, and how many published releases those are
}

export interface ListEntry {
  path:  string[];               // where the entry is in the document
  name:  string;                 // for people, e.g. "ACA"
  value: unknown;
}

// ── Constants ──────────────────────────────────────────────
// How far below the top level to look for lists, and how many to offer.
const MAX_LIST_DEPTH = 10;
const MAX_LISTS = 50;
// Objects of similar entries up to this size also offer the lists of each entry separately.
const SMALL_MAP = 5;
// Path steps; keys are strings.
const EACH = 0;                  // each item of an array
const ENTRY = 1;                 // each entry of a keyed list
// Properties that name an array item, best first.
const NAME_KEYS = ['id', 'code', 'name', 'title', 'key', 'version'];

type Step = string | typeof EACH | typeof ENTRY;

// ── Helpers ────────────────────────────────────────────────

//
// True for an object used as a list, keyed by a code or name, e.g. { "AAL": {…}, "ACA": {…} }:
// every value is an object, and most of their properties are shared.
//
const isKeyedList = (ob: Obj) => areAlike(Object.values(ob));

//
// True for two or more objects that mostly have the same properties.
//
export function areAlike(entries: unknown[]): boolean {

  if (entries.length < 2 || !entries.every(isObj)) {

    return false;

  }

  const counts = new Map<string, number>();
  let total = 0;

  for (const e of entries) {

    for (const k of Object.keys(e)) {

      counts.set(k, (counts.get(k) ?? 0) + 1); total++;

    }

  }

  const shared = [...counts.values()].filter((n) => n > entries.length / 2).reduce((a, n) => a + n, 0);
  return shared > total / 2;

}

function itemName(item: unknown, i: number): string {

  if (isObj(item)) {

    for (const k of NAME_KEYS) {

      const v = item[k];

      if ((typeof v === 'string' && v) || typeof v === 'number') {

        return String(v);

      }

    }

  }

  return `item ${i + 1}`;

}

// ── Finding lists ──────────────────────────────────────────
//
// Finds the lists that could be the list of samples: the top-level one, and those
// inside it. Objects of similar entries, keyed by a code or name, count as lists too.
// A list found in every item of another list is combined into one.
// @returns {SampleList[]} - outermost first; empty lists are left out
//
export function findSampleLists(value: unknown): SampleList[] {

  const lists: SampleList[] = [];
  let level: { path: Step[]; values: unknown[] }[] = [{ path: [], values: [value] }];
  const where = (path: Step[]) => path.map((s) => (s === EACH ? 'each item' : s === ENTRY ? 'each entry' : s)).join(' › ');

  for (let depth = 0; depth <= MAX_LIST_DEPTH; depth++) {

    const next: typeof level = [];

    for (const { path, values } of level) {

      if (lists.length >= MAX_LISTS) {

        return lists;

      }

      const items = (values.filter(Array.isArray) as unknown[][]).flat();

      if (items.length) {

        lists.push({ id: JSON.stringify([...path, EACH]), label: path.length ? `Inner array: ${where(path)}` : 'Top-level array', samples: items });
        next.push({ path: [...path, EACH], values: items });

      }

      const objects = values.filter((v) => isObj(v) && Object.keys(v).length > 0) as Obj[];

      if (objects.length && objects.every(isKeyedList)) {

        const entries = objects.flatMap((ob) => Object.values(ob));
        lists.push({ id: JSON.stringify([...path, ENTRY]), label: path.length ? `Each entry in: ${where(path)}` : 'Each top-level entry', samples: entries });
        next.push({ path: [...path, ENTRY], values: entries });

        if (entries.length > SMALL_MAP) {

          continue;

        }

      }

      const byKey = new Map<string, unknown[]>();

      for (const ob of objects) {

        for (const [k, v] of Object.entries(ob)) {

          if (typeof v === 'object' && v !== null) {

            const found = byKey.get(k);
            found ? found.push(v) : byKey.set(k, [v]);

          }

        }

      }

      byKey.forEach((vs, k) => next.push({ path: [...path, k], values: vs }));

    }

    level = next;

  }

  return lists;

}

//
// The same lists, with one more when the entries of this schema are not together in one of them: those at
// any depth, as in {"ACA": {"Definitions": {"ACA-Main": {…}}}}. Published releases are left out of it.
//
export function withAlike(schema: unknown, value: unknown, lists: SampleList[]): SampleList[] {

  const names = propertyNames(schema), all = findAlike(value, [names]), use = withoutReleases(all), releases = all.length - use.length;

  if (!all.length || !all[0].path.length || lists.some((l) => {

    const has = new Set(l.samples);
    return use.every((f) => has.has(f.value));

  })) {

    return lists;

  }

  return [{ id: JSON.stringify({ like: names }), samples: use.map((f) => f.value), spread: { all: new Set(all.map((f) => f.value)), releases },
    label: `Each entry like the schema${releases ? `, without ${releases} published ${releases === 1 ? 'release' : 'releases'}` : ''}` }, ...lists];

}

//
// Which list a schema most likely describes an entry of, from the property names they share.
// @returns {string} - a list id, or '' for the whole document
//
export function guessList(schema: unknown, value: unknown, lists: SampleList[]): string {

  const wanted = propertyNames(schema);

  if (!wanted.length) {

    return '';

  }

  // Shared names as a part of all names: 1 = the same properties.
  const score = (keys: Set<string>) => {

    const shared = wanted.filter((k) => keys.has(k)).length;
    return shared / (wanted.length + keys.size - shared);

  };

  const keysOf = (values: unknown[]) => new Set(values.slice(0, 50).flatMap((v) => (isObj(v) ? Object.keys(v) : [])));
  let best = { id: '', score: Math.max(0.5, score(keysOf([value]))) };

  const any = lists.find((l) => l.spread);

  for (const l of lists.filter((x) => x !== any)) {

    const s = score(keysOf(l.samples));

    if (s > best.score) {

      best = { id: l.id, score: s };

    }

  }

  // Entries at any depth, unless a plain list has more: nothing may be left out without a word.
  const plain = lists.find((l) => l.id === best.id);
  return any && (!plain || plain.samples.every((x) => any.spread!.all.has(x))) ? any.id : best.id;

}

//
// The list to check: the chosen one if this data has it, else the best guess.
//
export function listFor(chosen: string | undefined, schema: unknown, value: unknown, lists: SampleList[]): string {

  // Entries at any depth were chosen with the names of a schema that may have changed since.
  const id = chosen?.startsWith('{') ? lists.find((l) => l.spread)?.id : chosen;
  return id === '' || (id && listEntries(value, id).length) ? id : guessList(schema, value, lists);

}

// ── Entries ────────────────────────────────────────────────
//
// The entries of a document by the names of their properties. Errors are shown by name, so the names have
// to differ: when two are the same, all get the keys before them that tell them apart, e.g. "FBU › Main".
//
function alikeEntries(value: unknown, names: string[]): ListEntry[] {

  // The document itself is not an entry of it.
  const found = withoutReleases(findAlike(value, [names])).filter((f) => f.path.length);
  const isItem = (step: string) => /^\d+$/.test(step), differ = (all: string[]) => new Set(all).size === all.length;
  const tells = (i: number) => found.some((f) => f.path[i] !== found[0].path[i]);
  const own = found.map(({ path, value: v }) => (isItem(path.at(-1)!) ? itemName(v, Number(path.at(-1))) : path.at(-1)!));
  const longer = own.map((name, n) => [...found[n].path.slice(0, -1).filter((_, i) => tells(i)), name].join(' › '));
  const shown = differ(own) ? own : differ(longer) ? longer : found.map((f) => f.path.map((s) => (isItem(s) ? `item ${Number(s) + 1}` : s)).join(' › '));
  return found.map((f, i) => ({ path: f.path, name: shown[i], value: f.value }));

}

//
// The entries of a list, with their paths and names. Entries of a list inside another
// list are named after both, e.g. "ACA › item 3".
// @param id - from findSampleLists()
//
export function listEntries(value: unknown, id: string): ListEntry[] {

  let steps: Step[] | { like: string[] };

  try {

    steps = JSON.parse(id) as typeof steps;

  } catch {

    return [];

  }

  if (!Array.isArray(steps)) {

    return Array.isArray(steps?.like) ? alikeEntries(value, steps.like) : [];

  }

  let nodes: ListEntry[] = [{ path: [], name: '', value }];
  const join = (a: string, b: string) => (a ? `${a} › ${b}` : b);

  for (const s of steps) {

    nodes = nodes.flatMap((n): ListEntry[] => {

      if (s === EACH) {

        return Array.isArray(n.value) ? n.value.map((v, i) => ({ path: [...n.path, String(i)], name: join(n.name, itemName(v, i)), value: v as unknown })) : [];

      }

      if (!isObj(n.value)) {

        return [];

      }

      if (s === ENTRY) {

        return Object.entries(n.value).map(([k, v]) => ({ path: [...n.path, k], name: join(n.name, k), value: v }));

      }

      return Object.hasOwn(n.value, s) ? [{ path: [...n.path, s], name: n.name, value: n.value[s] }] : [];

    });

  }

  return nodes;

}
