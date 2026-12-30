// ----------------------------------------------------------------------------------
//  Name:    airline-files.ts
//  Author:  Mark Casey
//
//  Purpose: Splits a JSON file with several airlines into one file for each ICAO, kept in a
//           sub-folder named after it, and checks that those files, the main file and a
//           schema agree.
//
//  Exported API:
//   • AirlineList, Source, SplitItem, SplitPlan, FileCheck, SchemaToCheck, Link → interfaces
//   • CheckFiles                   → type
//   • findAirlineLists()           → AirlineList[]
//   • folderFor()                  → string
//   • loadSource()                 → Promise<Source>
//   • planSplit()                  → SplitPlan
//   • writeSplit()                 → Promise<void>
//   • checkFiles()                 → Promise<FileCheck>
//   • verifyAligned()              → Promise<SplitItem[]>
//   • loadLinks(), saveLink(), mainFileOf() → what is remembered of each main file
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { Draft } from './drafts';
import { groupProblems, type ProblemGroup } from './problem-groups';
import type { External } from './refs';
import { isObj, type Obj } from './schema-model';
import { count, fileName, pretty } from './text';
import { parseJson, validateAll, type Problem } from './validator';
import type { Workspace } from './workspace';

// ── Types ──────────────────────────────────────────────────
export interface AirlineList {
  id:       string;                                   // the path to the list, as JSON
  label:    string;                                   // for people, e.g. "airlines"
  entries:  { name: string; value: unknown }[];
  ignored:  string[];                                 // ICAOs without any data, e.g. "AAL": null
}

export interface Source {
  main:    string;                                    // the main file
  folder:  string;                                    // where the airline files are
  lists:   AirlineList[];                             // best guess first
  onDisk:  Map<string, string>;                       // the JSON files in the folder: name → text
  bigNumbers: boolean;                                // has numbers that may lose digits when written
}

export interface SplitItem {
  name:   string;                                     // the ICAO
  file:   string;                                     // its file name
  path:   string;
  text:   string;                                     // on disk if it matches the main file, else what to write
  state:  'new' | 'changed' | 'same';
}

export interface SplitPlan {
  list:   AirlineList;
  items:  SplitItem[];
  gone:   string[];                                   // files in the folder for airlines not in the main file
  ready:  boolean;                                    // the files match the main file
  key:    string;                                     // differs when a file does
}

export interface SchemaToCheck {
  text:       string;
  draft:      Draft;
  externals?: Record<string, External>;
  baseUri?:   string;
}

export interface FileCheck {
  total:   number;
  failed:  string[];                                  // ICAOs whose file does not match
  causes:  ProblemGroup[];
}

export type CheckFiles = (items: SplitItem[], s: SchemaToCheck, onProgress?: (done: number) => void) => Promise<FileCheck>;

// What is remembered of a main file between visits.
export interface Link {
  listId?: string;                                    // the chosen list, if not the first
  skip?:   string[];                                  // ICAOs left out
  schema?: string;                                    // the schema made for it
}

// ── Constants ──────────────────────────────────────────────
const LINKS_KEY = 'schema-explorer.airlines.v1';
const MAX_DEPTH = 3;
// An ICAO, with a suffix in some files: "AAL", "aal", "ETD_FFF", "ana-domestic". Demo airlines have four letters.
const ICAO = /^([A-Z]{3,4}|[a-z]{3})([-_].+)?$/;
// The property with the ICAO, in a list of airlines.
const ICAO_KEY = /^(airline_?)?icao(_?code)?$|^airline_?(id|code)$/i;
// The share of keys that has to look like an ICAO.
const MOST = 0.8;
// Names that Windows does not allow for files, with any extension. Some are possible ICAOs.
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;
// Integers of this many digits can be too large for JavaScript.
const BIG_NUMBER = /[:[,]\s*-?\d{16,}/;
// Shows progress and lets the page respond after this many files.
const PAUSE_EVERY = 5;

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

// ── Splitting ──────────────────────────────────────────────
// "data/all-prospects.json" → "data/all-prospects"
export const folderFor = (main: string) => main.replace(/\.json$/i, '');

const compact = (text: string) => {

  try {

    return JSON.stringify(JSON.parse(text));

  } catch {

    return undefined;

  }

};

// A file name for each airline, that every system accepts and no other airline has.
function fileNames(names: string[]): string[] {

  const used = new Set<string>();
  return names.map((name) => {

    let base = name.replace(/[^\w.-]/g, '_');
    base = RESERVED.test(base) ? `${base}_` : base;

    // Windows and macOS ignore case in file names.
    while (used.has(base.toLowerCase())) {

      base += '_';

    }

    used.add(base.toLowerCase());
    return `${base}.json`;

  });

}

//
// Reads the main file and the airline files that are already there.
// @throws when the main file cannot be read or is not valid JSON
//
export async function loadSource(ws: Workspace, main: string): Promise<Source> {

  const text = await ws.read(main), d = parseJson(text);

  if (d.errors.length) {

    throw new Error(`${main} has a syntax error on line ${text.slice(0, d.errors[0].offset).split('\n').length}.`);

  }

  const folder = folderFor(main);
  const names = (await ws.list(folder)).filter((n) => /\.json$/i.test(n) && !/\.schema\.json$/i.test(n));
  const texts = await Promise.all(names.map((n) => ws.read(`${folder}/${n}`)));
  return { main, folder, lists: findAirlineLists(d.value), onDisk: new Map(names.map((n, i) => [n, texts[i]])), bigNumbers: BIG_NUMBER.test(text) };

}

//
// Compares the main file with the files on disk.
// @returns {SplitPlan | null} - null when the main file has no airlines
//
export function planSplit(source: Source, { listId, skip = [] }: Link = {}): SplitPlan | null {

  const list = source.lists.find((l) => l.id === listId) ?? source.lists[0];

  if (!list) {

    return null;

  }

  const files = fileNames(list.entries.map((e) => e.name));
  const onDisk = new Map([...source.onDisk].map(([n, text]) => [n.toLowerCase(), text]));
  const items = list.entries.map(({ name, value }, i): SplitItem => {

    const disk = onDisk.get(files[i].toLowerCase());
    const state = disk === undefined ? 'new' : compact(disk) === JSON.stringify(value) ? 'same' : 'changed';
    return { name, file: files[i], path: `${source.folder}/${files[i]}`, state, text: state === 'same' ? disk! : `${pretty(value)}\n` };

  }).filter((x) => !skip.includes(x.name));
  const wanted = new Set(items.map((x) => x.file.toLowerCase()));
  return { list, items, gone: [...source.onDisk.keys()].filter((n) => !wanted.has(n.toLowerCase())), ready: items.length > 0 && items.every((x) => x.state === 'same'),
    key: items.map((x) => `${x.path}\n${x.text}`).join('\n') };

}

//
// Writes the new and changed files.
// @param remove - names of files to delete from the folder
//
export async function writeSplit(ws: Workspace, source: Source, plan: SplitPlan, remove: string[], onProgress?: (done: number) => void): Promise<void> {

  await ws.writeAll(plan.items.filter((x) => x.state !== 'same').map((x) => ({ path: x.path, content: x.text })), onProgress);

  for (const name of remove) {

    await ws.remove(`${source.folder}/${name}`);

  }

}

// ── Checking ───────────────────────────────────────────────
//
// Checks each airline's file against the schema.
// @throws when the schema itself cannot be used
//
export const checkFiles: CheckFiles = async (items, s, onProgress) => {

  const problems: Problem[] = [], failed: string[] = [];

  for (const [i, x] of items.entries()) {

    if (i % PAUSE_EVERY === 0) {

      onProgress?.(i);
      await new Promise((r) => setTimeout(r));

    }

    const r = validateAll(s.text, x.text, s.draft, s.externals, s.baseUri);

    if (!r.schemaUsable) {

      throw new Error(r.loadingRefs ? 'The schemas it refers to are still being read. Try again in a moment.' : `The schema has an error: ${r.schemaProblems.find((p) => p.severity === 'error')?.message ?? 'it cannot be used'}`);

    }

    if (!r.dataValid) {

      failed.push(x.name);
      problems.push(...r.dataProblems.map((p) => ({ ...p, id: `${x.name}-${p.id}`, entry: x.name })));

    }

  }

  return { total: items.length, failed, causes: groupProblems(problems) };

};

const some = (names: string[]) => names.slice(0, 5).join(', ') + (names.length > 5 ? ` and ${names.length - 5} more` : '');

//
// Reads everything from disk again and makes sure that the main file, the airline files and the
// schema agree.
// @param check - checkFiles(), or the same in a worker
// @returns {Promise<SplitItem[]>} - the files, as they were checked
// @throws with what does not agree
//
export async function verifyAligned(ws: Workspace, main: string, link: Link, schema: SchemaToCheck & { path: string }, check = checkFiles): Promise<SplitItem[]> {

  if ((await ws.read(schema.path)).trimEnd() !== schema.text.trimEnd()) {

    throw new Error(`${schema.path} on disk is not the same as the schema in the editor. Save it first.`);

  }

  const source = await loadSource(ws, main), plan = planSplit(source, link);

  if (!plan?.items.length) {

    throw new Error(`${main} has no airlines any more.`);

  }

  const behind = plan.items.filter((x) => x.state !== 'same').map((x) => x.file);

  if (behind.length) {

    throw new Error(`${count(behind.length, 'file')} in ${source.folder} ${behind.length === 1 ? 'does' : 'do'} not match ${fileName(main)}: ${some(behind)}. Split it again first.`);

  }

  const { failed, total } = await check(plan.items, schema);

  if (failed.length) {

    throw new Error(`${failed.length} of ${count(total, 'airline file')} ${failed.length === 1 ? 'does' : 'do'} not match the schema: ${some(failed)}.`);

  }

  return plan.items;

}

// ── Remembering ────────────────────────────────────────────
export function loadLinks(): Record<string, Link> {

  try {

    return JSON.parse(localStorage.getItem(LINKS_KEY) ?? '{}');

  } catch {

    return {};

  }

}

export function saveLink(main: string, link: Link): Record<string, Link> {

  const all = { ...loadLinks(), [main]: link };

  try {

    localStorage.setItem(LINKS_KEY, JSON.stringify(all));

  } catch { /* full or blocked: it is asked again next time */ }

  return all;

}

// The main file a saved schema was made for.
export const mainFileOf = (links: Record<string, Link>, schema: string | undefined) => (schema ? Object.keys(links).find((m) => links[m].schema === schema) : undefined);
