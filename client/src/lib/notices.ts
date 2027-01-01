// ----------------------------------------------------------------------------------
//  Name:    notices.ts
//  Author:  Mark Casey
//
//  Purpose: What the subscribers of a schema were told last, and what changed since. It is kept in
//           announced.json beside the catalog, which the team shares through git. Names and
//           addresses are not in it.
//
//  Exported API:
//   • Announced, Change, Notice    → interfaces
//   • loadNotice()                 → Promise<Notice>
//   • changesSince()               → Change[]
//   • announce()                   → Promise<string>
//   • besideCatalog()              → string
//   • versionLink()                → string
//   • newFolders()                 → Promise<string[]>
//   • schemaOfFolder()             → CatalogSchema
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { ANNOUNCED_FILE, ANNOUNCED_FORMAT, DEFAULT_SCHEMA_FOLDER } from './config';
import { joinPath } from './places';
import { compareVersions, today, type Catalog, type CatalogFile, type CatalogSchema, type CatalogVersion } from './registry';
import { NOTES_FILE } from './release-notes';
import { isObj } from './schema-model';
import { gapParts } from './text-gaps';
import type { Workspace } from './workspace';

// ── Types ──────────────────────────────────────────────────
// A version as it was announced.
interface Seen {
  deprecated?: boolean;
  eol?:        string;
  print?:      string;             // of the schema file, to see that it was edited
  reminded?:   string;             // the end date that a reminder was sent for
}

export interface Announced {
  date:       string;
  deprecated: boolean;             // the whole schema
  versions:   Record<string, Seen>;
}

export interface Change {
  kind:    'added' | 'edited' | 'removed' | 'deprecated' | 'restored' | 'end' | 'ending';
  version: string;                 // '' = the whole schema
  short:   string;                 // for a list or a subject
  text:    string;                 // for the email, as Markdown
}

export interface Notice {
  schema:  CatalogSchema;
  last:    Announced | null;       // null = nothing was announced yet
  prints:  Record<string, string>; // by version, of the schema files that are there
  notes:   Record<string, string>; // by version, the link to the release notes
  drafts:  string[];               // versions with release notes that are not finished
  changes: Change[];
}

// ── Constants ──────────────────────────────────────────────
const SOON = 30;                   // days before an end date that a reminder is due
const DAY = 86_400_000;

// ── Helpers ────────────────────────────────────────────────
// A file in the folder of the catalog.
export const besideCatalog = (file: CatalogFile, ...parts: string[]) => joinPath(file.path.slice(0, Math.max(0, file.path.lastIndexOf('/'))), ...parts);

const folderOf = (path: string) => path.slice(0, path.lastIndexOf('/'));
const endOf = (v: CatalogVersion) => (v.eol_date ?? '').slice(0, 10);

// A link in Markdown, or only its text when there is no address for it.
const link = (text: string, url?: string) => (url && /^https?:\/\//i.test(url) ? `[${text}](${url.replace(/[\s()]/g, (c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`)})` : text);

export const versionLink = (v: CatalogVersion) => link(v.version, v.url);

// The same for the same JSON, however it is laid out.
async function printOf(text: string): Promise<string> {

  let same = text;

  try {

    same = JSON.stringify(JSON.parse(text));

  } catch { /* not JSON: its text counts */ }

  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(same));
  return [...new Uint8Array(hash)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');

}

// ── The record ─────────────────────────────────────────────
// @throws when the file is there but cannot be used, so that it is never overwritten
async function readRecord(ws: Workspace, path: string): Promise<{ schemas: Record<string, Announced>; [other: string]: unknown }> {

  if (!await ws.has(path)) {

    return { format: ANNOUNCED_FORMAT, schemas: {} };

  }

  let value: unknown;

  try {

    value = JSON.parse(await ws.read(path));

  } catch (e) {

    throw new Error(`${path} is not valid JSON. Correct it or restore it with git. ${(e as Error).message}`);

  }

  if (!isObj(value) || !isObj(value.schemas) || !Object.values(value.schemas).every((s) => isObj(s) && isObj(s.versions))) {

    throw new Error(`${path} is not a list of what was announced. Restore it with git, or remove it to start again.`);

  }

  return value as { schemas: Record<string, Announced> };

}

// ── What changed ───────────────────────────────────────────
function isDue(v: CatalogVersion, day: string): boolean {

  const days = (Date.parse(endOf(v)) - Date.parse(day)) / DAY;
  return days >= 0 && days <= SOON;

}

//
// What the subscribers do not know yet, the most important first. When nothing was announced before,
// only the latest version counts as new.
// @param day - today, as yyyy-mm-dd
//
export function changesSince(s: CatalogSchema, last: Announced | null, prints: Record<string, string>, notes: Record<string, string>, day = today()): Change[] {

  const out: Change[] = [];
  const add = (kind: Change['kind'], version: string, short: string, text: string) => out.push({ kind, version, short, text });
  const newest = s.latest_version;

  if (last && !last.deprecated !== !s.deprecated) {

    add(s.deprecated ? 'deprecated' : 'restored', '', s.deprecated ? 'schema deprecated' : 'schema no longer deprecated',
      s.deprecated ? '**The whole schema is deprecated.** Do not start using it.' : 'The schema is no longer deprecated.');

  }

  for (const v of [...s.versions].sort((a, b) => compareVersions(b.version, a.version))) {

    const was = last ? last.versions[v.version] : v.version === newest ? undefined : { deprecated: v.deprecated, eol: endOf(v) } as Seen;
    const name = versionLink(v), end = endOf(v), print = prints[v.version];

    if (!was) {

      const more = [v.breaking ? 'It is a breaking change: existing data may stop being valid.' : '', v.deprecated ? `It is deprecated${end && `, and ends on ${end}`}.` : end && `It ends on ${end}.`,
        notes[v.version] ? `Read the ${link('release notes', notes[v.version])}.` : ''].filter(Boolean);
      add('added', v.version, `${v.version} released${v.breaking ? ' (breaking)' : ''}`, [`**Version ${name} is released.**`, ...more].join(' '));
      continue;

    }

    if (was.print && print && was.print !== print) {

      add('edited', v.version, `${v.version} edited`, `**Version ${name} was edited.** Get the schema file again.`);

    }

    const moved = (was.eol ?? '') !== end;

    if (!was.deprecated !== !v.deprecated) {

      add(v.deprecated ? 'deprecated' : 'restored', v.version, `${v.version} ${v.deprecated ? 'deprecated' : 'no longer deprecated'}`,
        v.deprecated ? `**Version ${name} is deprecated.** Move to ${newest && newest !== v.version ? `version ${newest}` : 'a newer version'}${end ? ` before ${end}` : ''}.` : `Version ${name} is no longer deprecated.${moved && end ? ` It ends on ${end}.` : ''}`);

    } else if (moved) {

      add('end', v.version, end ? `${v.version} ends ${end}` : `${v.version} has no end date`, end ? `**Version ${name} ends on ${end}**${was.eol ? `, and not on ${was.eol}` : ''}.` : `Version ${name} no longer has an end date.`);

    } else if (isDue(v, day) && was.reminded !== end) {

      add('ending', v.version, `${v.version} ends ${end}`, `**Reminder: version ${name} ends on ${end}.**${newest && newest !== v.version ? ` Move to version ${newest} before then.` : ''}`);

    }

  }

  for (const version of Object.keys(last?.versions ?? {}).filter((x) => !s.versions.some((v) => v.version === x)).sort(compareVersions)) {

    add('removed', version, `${version} removed`, `**Version ${version} was removed.** Do not use it any more.`);

  }

  const order: Change['kind'][] = ['added', 'edited', 'removed', 'deprecated', 'end', 'ending', 'restored'];
  return out.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));

}

//
// Reads the files of a schema, and compares them with what was announced.
//
export async function loadNotice(ws: Workspace, file: CatalogFile, schema: CatalogSchema, day = today()): Promise<Notice> {

  const record = await readRecord(ws, besideCatalog(file, ANNOUNCED_FILE));
  const last = Object.hasOwn(record.schemas, schema.id) ? record.schemas[schema.id] : null;
  const prints: Record<string, string> = {}, notes: Record<string, string> = {}, drafts: string[] = [];

  await Promise.all(schema.versions.map(async (v) => {

    const path = v.source_path && file.root + v.source_path;

    if (!path || !await ws.has(path)) {

      return;

    }

    prints[v.version] = await printOf(await ws.read(path));
    const at = joinPath(folderOf(path), NOTES_FILE);

    if (await ws.has(at)) {

      if (v.url) {

        notes[v.version] = `${folderOf(v.url)}/${NOTES_FILE}`;

      }

      if (gapParts(await ws.read(at)).length) {

        drafts.push(v.version);

      }

    }

  }));

  return { schema, last, prints, notes, drafts, changes: changesSince(schema, last, prints, notes, day) };

}

//
// Writes down that the subscribers know everything in a notice.
// @returns the path of the record
//
export async function announce(ws: Workspace, file: CatalogFile, { schema, last, prints }: Notice, day = today()): Promise<string> {

  const path = besideCatalog(file, ANNOUNCED_FILE);
  const record = await readRecord(ws, path);            // read again: others can have announced something else
  const versions: Record<string, Seen> = {};

  for (const v of schema.versions) {

    const was = last?.versions[v.version], end = endOf(v), print = prints[v.version] ?? was?.print;
    const reminded = isDue(v, day) ? end : was?.reminded === end ? end : '';
    versions[v.version] = { ...(v.deprecated ? { deprecated: true } : {}), ...(end ? { eol: end } : {}), ...(print ? { print } : {}), ...(reminded ? { reminded } : {}) };

  }

  const all = { ...record.schemas, [schema.id]: { date: day, deprecated: !!schema.deprecated, versions } };
  const schemas = Object.fromEntries(Object.entries(all).sort(([a], [b]) => (a < b ? -1 : 1)));
  await ws.write(path, `${JSON.stringify({ ...record, schemas }, null, 2)}\n`);
  return path;

}

// ── Schema types ───────────────────────────────────────────
//
// Folders such as airline-definition-schemas that are not in the catalog yet, so they cannot have
// subscribers.
//
export async function newFolders(ws: Workspace, file: CatalogFile, catalog: Catalog): Promise<string[]> {

  const root = file.root ? await ws.folder(file.root) : ws;
  const known = new Set(catalog.schemas.flatMap((s) => [s.source_path || `${s.id}-schemas`, ...s.versions.map((v) => v.source_path ?? '')]).map((p) => p.split('/')[0].toLowerCase()));
  return (await root?.topFolders() ?? []).filter((f) => /.-schemas$/i.test(f) && f !== DEFAULT_SCHEMA_FOLDER.split('/')[0] && !known.has(f.toLowerCase()));

}

// An entry for such a folder, to be completed by the user.
export function schemaOfFolder(folder: string): CatalogSchema {

  const id = folder.replace(/-schemas$/i, '');
  return { id, title: `${id.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')} Schema`, description: '', owner: '', status: 'draft', deprecated: false, source_path: folder, documentation_url: '', subscribers: [], versions: [] };

}
