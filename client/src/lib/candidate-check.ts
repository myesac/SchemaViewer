// ----------------------------------------------------------------------------------
//  Name:    candidate-check.ts
//  Author:  Mark Casey
//
//  Purpose: Finds out whether a change request is in a schema. The schema itself says so: its first
//           note lists the requests in it, and the notes and descriptions further down name the
//           request they come from. Only that counts as applied. Release notes and new or removed
//           names point to a request too, but a person has to look at those.
//
//  Exported API:
//   • Mentions                     → interface
//   • Verdict, Finding             → types
//   • mentionsIn()                 → Map<string, Mentions>
//   • namesIn()                    → Set<string>
//   • CheckWith                    → interface
//   • checkCandidate()             → Finding
//   • SchemaFile                   → interface
//   • findSchema()                 → Promise<SchemaFile | null>
//   • readCheckWith()              → Promise<CheckWith>
//   • notIn()                      → { c, partly }[]
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { askedIn, type Candidate } from './candidates';
import type { Seg } from './schema-model';
import { DRAFT_FOLDER } from './config';
import { joinPath } from './places';
import { compareVersions, isVersion } from './registry';
import { count } from './text';
import type { Workspace } from './workspace';

// ── Types ──────────────────────────────────────────────────
// Where a schema names a request.
export interface Mentions {
  listed: boolean;                 // in the note at the top
  partly: boolean;                 // that note says "parts of"
  places: Seg[][];                 // the parts of the schema that name it
}

// unsure = something points to it, but the schema does not name it.
export type Verdict = 'applied' | 'partly' | 'unsure' | 'missing';

export interface Finding {
  verdict: Verdict;
  why:     string[];               // sentences to show
  places:  Seg[][];                // the first few places
}

export interface CheckWith {
  mentions: Map<string, Mentions>;
  notes:    string;                // the release notes; '' = none
  names:    Set<string>;
  before:   Set<string> | null;    // the names in the version before; null = there is none
}

// Where the schema of a version is. draft: it is not released yet, so it can still change.
export interface SchemaFile { path: string; draft: boolean }

// ── Constants ──────────────────────────────────────────────
const MAX_PLACES = 5;
const MAX_NAMES = 4;
// "SCR-004, 005 and 009; parts of 039 and 044": the numbers after the first can stand alone.
const RUN = /(?:parts? of\s+)?SCR-\d+(?:(?:\s*[,;&/]\s*(?:and\s+)?|\s+and\s+)(?:parts? of\s+)?(?:SCR-\d+|\d{3}(?=\s*(?:[,;&/).]|and\b|$))))*/gi;
const ONE = /(parts? of\s+)?(?:SCR-)?(\d+)|;/gi;

// ── Reading a schema ───────────────────────────────────────
const idOf = (n: string) => `SCR-${String(Number(n)).padStart(3, '0')}`;

// The requests that a text names, and whether it says that only parts of them are in.
function named(text: string): Map<string, boolean> {

  const out = new Map<string, boolean>();

  for (const [run] of text.matchAll(RUN)) {

    let partly = false;

    for (const m of run.matchAll(ONE)) {

      if (!m[2]) {

        partly = false; continue;

      }

      partly ||= !!m[1];
      out.set(idOf(m[2]), partly && (out.get(idOf(m[2])) ?? true));

    }

  }

  return out;

}

// Calls visit with every text in a value, and the path of what holds it.
function eachText(value: unknown, visit: (text: string, path: Seg[]) => void, path: Seg[] = []): void {

  for (const [k, v] of Object.entries(value as object)) {

    if (typeof v === 'string') {

      visit(v, path);

    } else if (v && typeof v === 'object') {

      eachText(v, visit, [...path, Array.isArray(value) ? Number(k) : k]);

    }

  }

}

//
// Every request a schema names, by id.
//
export function mentionsIn(schema: object): Map<string, Mentions> {

  const out = new Map<string, Mentions>();

  eachText(schema, (text, path) => {

    for (const [id, partly] of named(text)) {

      const m = out.get(id) ?? { listed: false, partly: false, places: [] };
      out.set(id, m);

      if (path.length) {

        m.places.push(path);

      } else {

        m.partly = partly && (m.partly || !m.listed); m.listed = true;

      }

    }

  });

  return out;

}

//
// Every name and value in a schema, to see which are new or gone since another one.
//
export function namesIn(schema: unknown, out = new Set<string>()): Set<string> {

  if (typeof schema === 'string') {

    out.add(schema);

  } else if (schema && typeof schema === 'object') {

    for (const [k, v] of Object.entries(schema)) {

      out.add(k); namesIn(v, out);

    }

  }

  return out;

}

// ── Checking ───────────────────────────────────────────────
// The names in what a request asks for that can only be names: with a "_", or starting with "x-".
const namesAsked = (c: Candidate) => [...new Set(askedIn(c.text).match(/\b(?:x-[a-z][\w-]*|[a-z][a-z0-9]*(?:_[a-z0-9]+)+)\b/g))];

const list = (names: string[]) => names.slice(0, MAX_NAMES).join(', ') + (names.length > MAX_NAMES ? ` and ${names.length - MAX_NAMES} more` : '');

export function checkCandidate(c: Candidate, { mentions, notes, names, before }: CheckWith): Finding {

  const m = mentions.get(c.id), why: string[] = [];

  if (m?.listed) {

    why.push(m.partly ? 'The note at the top of the schema says that parts of it are in.' : 'It is in the list of changes at the top of the schema.');

  }

  if (m?.places.length) {

    why.push(`The schema names it in ${count(m.places.length, 'place')}.`);

  }

  if (m) {

    return { verdict: m.partly ? 'partly' : 'applied', why, places: m.places.slice(0, MAX_PLACES) };

  }

  const asked = namesAsked(c);
  const added = before ? asked.filter((n) => names.has(n) && !before.has(n)) : [], gone = before ? asked.filter((n) => !names.has(n) && before.has(n)) : [];

  if (named(notes).has(c.id)) {

    why.push('The release notes name it.');

  }

  if (added.length) {

    why.push(`New in this version, and in the request: ${list(added)}.`);

  }

  if (gone.length) {

    why.push(`No longer in this version, and in the request: ${list(gone)}.`);

  }

  return { verdict: why.length ? 'unsure' : 'missing', why: ['The schema does not name it.', ...why], places: [] };

}

// ── The schema of a version ────────────────────────────────
// The schema file in a version's folder; '' when there is none.
async function schemaIn(ws: Workspace, folder: string): Promise<string> {

  const files = (await ws.list(folder)).filter((f) => /\.json$/i.test(f));
  const file = files.find((f) => /schema\.json$/i.test(f));
  return file ? joinPath(folder, file) : '';

}

//
// The released schema of a version, or its draft when it is not released yet.
// @param released   - the folder with the released schemas, in the root folder
// @param candidates - the folder with the change requests, which has the drafts
//
export async function findSchema(ws: Workspace, released: string, candidates: string, version: string): Promise<SchemaFile | null> {

  const file = await schemaIn(ws, joinPath(released, version)), draft = file ? '' : await schemaIn(ws, joinPath(candidates, version, DRAFT_FOLDER));
  return file || draft ? { path: file || draft, draft: !file } : null;

}

//
// Reads a schema, with its release notes and the names of the version before it.
// @throws when it cannot be read
//
export async function readCheckWith(ws: Workspace, released: string, version: string, { path }: SchemaFile): Promise<CheckWith> {

  const parse = async (p: string) => {

    const value: unknown = JSON.parse(await ws.read(p));
    return value && typeof value === 'object' ? value : {};

  };

  const folder = path.slice(0, path.lastIndexOf('/'));
  const schema = await parse(path).catch((e: Error) => {

    throw new Error(`${path} cannot be read: ${e.message}`, { cause: e });

  });
  const older = ((await (await ws.folder(released))?.topFolders()) ?? []).filter((v) => isVersion(v) && compareVersions(v, version) < 0).sort(compareVersions).pop();
  const oldFile = older ? await schemaIn(ws, joinPath(released, older)) : '';
  // Only helps with requests the schema does not name, so an older schema that cannot be read is no problem.
  const before = oldFile ? await parse(oldFile).then(namesIn, () => null) : null;
  const notes = (await ws.list(folder)).find((f) => /^release-?notes\.md$/i.test(f));

  return { mentions: mentionsIn(schema), notes: notes ? await ws.read(`${folder}/${notes}`) : '', names: namesIn(schema), before };

}

// ── Before a release ───────────────────────────────────────
//
// The requests that are not in a schema that is about to be released.
// @param decided - what a person said about a request; undefined = nothing, so the schema has to name it
//
export function notIn(items: Candidate[], schema: unknown, decided: (c: Candidate) => boolean | undefined): { c: Candidate; partly: boolean }[] {

  const all: CheckWith = { mentions: mentionsIn(schema && typeof schema === 'object' ? schema : {}), notes: '', names: new Set(), before: null };
  return items.map((c) => ({ c, verdict: checkCandidate(c, all).verdict })).filter(({ c, verdict }) => !(decided(c) ?? verdict === 'applied')).map(({ c, verdict }) => ({ c, partly: verdict === 'partly' }));

}
