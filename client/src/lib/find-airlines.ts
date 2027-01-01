// ----------------------------------------------------------------------------------
//  Name:    find-airlines.ts
//  Author:  Mark Casey
//
//  Purpose: Finds the airlines in a data file, as keys or as items with an ICAO property, and says
//           which airline a part of the file is about.
//
//  Exported API:
//   • AirlineList                  → interface
//   • findAirlineLists()           → AirlineList[]
//   • airlinePlaces()              → string[][]
//   • airlineFinder()              → (path) => string
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { isObj, type Obj } from './schema-model';
import { isSplit } from './split-files';
import { fileName } from './text';

// ── Types ──────────────────────────────────────────────────
export interface AirlineList {
  id:       string;                                   // the path to the list, as JSON
  label:    string;                                   // for people, e.g. "airlines"
  entries:  { name: string; value: unknown }[];
  ignored:  string[];                                 // ICAOs without any data, e.g. "AAL": null
}

// ── Constants ──────────────────────────────────────────────
const MAX_DEPTH = 3;
// An ICAO, with a suffix in some files: "AAL", "aal", "ETD_FFF", "ana-domestic". Demo airlines have four letters.
const ICAO = /^([A-Z]{3,4}|[a-z]{3})([-_].+)?$/;
// The property with the ICAO, in a list of airlines.
const ICAO_KEY = /^(airline_?)?icao(_?code)?$|^airline_?(id|code)$/i;
// The share of keys that has to look like an ICAO.
const MOST = 0.8;

// ── Finding the airlines ───────────────────────────────────
function keyedAirlines(v: Obj): Pick<AirlineList, 'entries' | 'ignored'> | null {

  // Values such as "lastRun" beside the airlines are not entries.
  const all = Object.entries(v), entries = all.filter(([, x]) => typeof x === 'object' && x !== null);
  const codes = entries.filter(([k]) => ICAO.test(k));
  const enough = codes.length > 1 || (codes.length === 1 && /^[A-Z]/.test(codes[0][0]));

  if (!enough || codes.length < entries.length * MOST) {

    return null;

  }

  return { entries: entries.map(([name, value]) => ({ name, value })), ignored: all.filter(([k, x]) => ICAO.test(k) && (typeof x !== 'object' || x === null)).map(([k]) => k) };

}

function listedAirlines(v: unknown[]): Pick<AirlineList, 'entries' | 'ignored'> | null {

  const items = v.filter(isObj);
  const key = items.length && items.length === v.length ? Object.keys(items[0]).find((k) => ICAO_KEY.test(k)) : undefined;

  if (!key || !items.every((x) => typeof x[key] === 'string' && ICAO.test(x[key]))) {

    return null;

  }

  const byName = new Map<string, unknown[]>();

  for (const x of items) {

    byName.set(x[key] as string, [...(byName.get(x[key] as string) ?? []), x]);

  }

  // When an airline has several items, every file holds a list, so that one schema fits them all.
  const single = byName.size === items.length;
  return { entries: [...byName].map(([name, values]) => ({ name, value: single ? values[0] : values })), ignored: [] };

}

//
// The places in a document that hold a set of airlines: an object keyed by ICAO, or a list
// whose items have an ICAO property. The most likely one comes first.
//
export function findAirlineLists(value: unknown): AirlineList[] {

  const found: (AirlineList & { rank: number })[] = [];

  const visit = (v: unknown, path: string[]) => {

    const here = Array.isArray(v) ? listedAirlines(v) : isObj(v) ? keyedAirlines(v) : null;

    if (here) {

      const name = path[path.length - 1];
      found.push({ id: JSON.stringify(path), label: path.length ? path.join(' › ') : 'the top level', ...here, rank: path.length - (name && /airline|icao|carrier/i.test(name) ? MAX_DEPTH : 0) });
      return;

    }

    if (isObj(v) && path.length < MAX_DEPTH) {

      Object.entries(v).forEach(([k, x]) => visit(x, [...path, k]));

    }

  };

  visit(value, []);
  return found.sort((a, b) => a.rank - b.rank).map(({ rank: _, ...l }) => l);

}

// ── Which airline ──────────────────────────────────────────
const at = (value: unknown, path: string[]) => path.reduce<unknown>((v, k) => (typeof v === 'object' && v !== null ? (v as Obj)[k] : undefined), value);

//
// Where the airlines are in the document. One airline can be in several places.
//
export const airlinePlaces = (value: unknown): string[][] => findAirlineLists(value).flatMap((l) => {

  const path = JSON.parse(l.id) as string[], list = at(value, path);
  return (Array.isArray(list) ? list.map((_, i) => String(i)) : l.entries.map((e) => e.name)).map((k) => [...path, k]);

});

//
// Says which airline a place in the document is about, by its code without a suffix: "ETD" for etd_fff.
// The first one on the way down counts, a key or an ICAO property, as an airline can name others, such as
// its partners. After that the name of the file, when it is one of the files of an airline.
// @returns a function that gives the code, or '' when nothing says so
//
export function airlineFinder(value: unknown, file: string): (path: string[]) => string {

  const keyed = new Set(findAirlineLists(value).filter((l) => !Array.isArray(at(value, JSON.parse(l.id) as string[]))).map((l) => l.id));
  const name = fileName(file).replace(/\.json$/i, ''), ofFile = ICAO.test(name) && (isSplit(file) || /^[A-Z]/.test(name)) ? name : '';

  const find = (path: string[]) => {

    let v = value;

    for (let i = 0; i <= path.length && typeof v === 'object' && v !== null; i++) {

      const own = isObj(v) && Object.entries(v).find(([k, x]) => ICAO_KEY.test(k) && typeof x === 'string' && ICAO.test(x));

      if (own) {

        return own[1] as string;

      }

      if (i < path.length && ICAO.test(path[i]) && keyed.has(JSON.stringify(path.slice(0, i)))) {

        return path[i];

      }

      v = (v as Obj)[path[i]];

    }

    return ofFile;

  };

  return (path) => find(path).split(/[-_]/)[0].toUpperCase();

}
