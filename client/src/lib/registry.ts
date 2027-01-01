// ----------------------------------------------------------------------------------
//  Name:    registry.ts
//  Author:  Mark Casey
//
//  Purpose: The ADF registry (registry/catalog.json): reading and writing it, checking
//           it for mistakes, and adding (promoting) schema versions. Fields this app
//           does not know are kept as they are.
//
//  Exported API:
//   • Subscriber, CatalogVersion, CatalogSchema, Catalog → interfaces
//   • CatalogFile                  → interface
//   • CatalogIssue                 → interface
//   • Promotion, Example           → interfaces
//   • parseCatalog()               → Catalog | null
//   • loadCatalog()                → Promise<CatalogFile | null>
//   • saveCatalog()                → Promise<CatalogFile>
//   • serializeCatalog()           → string
//   • findMissing()                → Promise<Set<string>>
//   • checkCatalog()               → CatalogIssue[]
//   • Attention                    → interface
//   • needsAttention()             → Attention[]
//   • otherVersion()               → string | undefined
//   • compareVersions()            → number
//   • highestVersion()             → string | undefined
//   • versionBefore()              → string
//   • nextVersion()                → string
//   • versionDefaults()            → Pick<CatalogVersion, …>
//   • writeRelease()               → Promise<void>
//   • promote(), addDraft()        → Catalog
//   • schemaLike()                 → number
//   • isVersion(), isEmail(), slug(), today() → helpers
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { REGISTRY_FOLDER } from './config';
import { isObj } from './schema-model';
import type { Workspace } from './workspace';

// ── Types ──────────────────────────────────────────────────
export interface Subscriber { name: string; email: string; [other: string]: unknown }

export interface CatalogVersion {
  version:      string;
  major?:       string;
  url?:         string;
  source_path?: string;
  git_tag?:     string;
  released?:    string;
  deprecated?:  boolean;
  breaking?:    boolean;
  eol_date?:    string;
  examples?:    string[];
  [other: string]: unknown;
}

export interface CatalogSchema {
  id:                 string;
  title:              string;
  description?:       string;
  owner?:             string;
  latest_version?:    string;
  latest_major?:      string;
  status?:            string;
  deprecated?:        boolean;
  source_path?:       string;
  documentation_url?: string;
  subscribers:        Subscriber[];
  versions:           CatalogVersion[];
  [other: string]: unknown;
}

export interface Catalog {
  generated?: string;
  title?:     string;
  repo_url?:  string;
  schemas:    CatalogSchema[];
  [other: string]: unknown;
}

export interface CatalogFile {
  path:    string;                // the catalog, relative to the registry folder
  root:    string;                // what source paths are relative to: '' or 'sub-folder/'
  text:    string;                // as read from disk
  catalog: Catalog;
}

export type CatalogTab = 'details' | 'versions' | 'subscribers';

export interface CatalogIssue {
  severity: 'error' | 'warning';  // errors must be fixed before saving
  schema:   number;               // index in catalog.schemas
  tab:      CatalogTab;
  message:  string;
  version?: string;               // the version it is about
  fix?:     'fill' | 'latest';    // how it can be corrected: from the version number, or by making it the latest
}

export interface Promotion {
  schema:      number | null;     // index of the schema to add a version to; null = a new schema
  details:     Pick<CatalogSchema, 'id' | 'title' | 'description' | 'owner' | 'source_path'>;   // for a new schema
  version:     string;
  released:    string;
  breaking:    boolean;
  latest:      boolean;
  subscribers: Subscriber[];
  examples?:   string[];          // paths of the example files, as in the catalog
}

// A file that is released with a schema.
export interface Example { path: string; content: string }

// ── Constants ──────────────────────────────────────────────
const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;
const DATE = /^\d{4}-\d{2}-\d{2}/;

// ── Helpers ────────────────────────────────────────────────
const objects = (v: unknown) => (Array.isArray(v) ? v.filter(isObj) : []);
const text = (v: unknown) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v));

export const isVersion = (v: string) => VERSION.test(v);
export const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
export const slug = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// Today's date where the user is, as yyyy-mm-dd.
export function today(): string {

  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');

}

// ── Versions ───────────────────────────────────────────────
//
// Orders versions; a pre-release comes before its release, and invalid ones come first.
//
export function compareVersions(a: string, b: string): number {

  const x = VERSION.exec(a), y = VERSION.exec(b);

  if (!x || !y) {

    return x ? 1 : y ? -1 : 0;

  }

  for (let i = 1; i <= 3; i++) {

    if (x[i] !== y[i]) {

      return Number(x[i]) - Number(y[i]);

    }

  }

  if (x[4] === y[4]) {

    return 0;

  }

  return !x[4] ? 1 : !y[4] ? -1 : x[4].localeCompare(y[4], undefined, { numeric: true });

}

export const highestVersion = (s: CatalogSchema) => s.versions.map((v) => v.version).filter(isVersion).sort(compareVersions).pop();

// The highest one below a version; '' = there is none.
export const versionBefore = (all: string[], version: string) => all.filter((v) => isVersion(v) && compareVersions(v, version) < 0).sort(compareVersions).at(-1) ?? '';

export function nextVersion(from: string | undefined, bump: 'major' | 'minor' | 'patch'): string {

  const m = VERSION.exec(from ?? '');

  if (!m) {

    return '1.0.0';

  }

  const [a, b, c] = m.slice(1, 4).map(Number);
  return bump === 'major' ? `${a + 1}.0.0` : bump === 'minor' ? `${a}.${b + 1}.0` : `${a}.${b}.${c + 1}`;

}

// "2.1.0" → "v2"; before 1.0 the minor version counts too: "0.1.0" → "v0.1".
const majorOf = (version: string) => {

  const m = VERSION.exec(version);
  return m ? (m[1] === '0' ? `v0.${m[2]}` : `v${m[1]}`) : '';

};

//
// The fields that follow from a version number, in the same pattern as the schema's other versions.
//
export function versionDefaults(catalog: Catalog, s: Pick<CatalogSchema, 'id' | 'source_path' | 'versions'>, version: string) {

  const known = [...s.versions].sort((a, b) => compareVersions(b.version, a.version)).find((v) => /\.json$/i.test(text(v.source_path)));
  const file = known?.source_path?.split('/').pop() ?? `${s.id}-schema.json`;
  const folder = (s.source_path || `${s.id}-schemas`).replace(/\/+$/, '');
  const source_path = `${folder}/${version}/${file}`;
  const repo = text(catalog.repo_url).replace(/\/+$/, '');
  return { major: majorOf(version), url: repo ? `${repo}/tree/main/${source_path}` : '', source_path, git_tag: `${s.id}/v${version}` };

}

// ── Reading and writing ────────────────────────────────────
//
// @returns {Catalog | null} - null if this is not a schema catalog
//
export function parseCatalog(value: unknown): Catalog | null {

  if (!isObj(value) || !Array.isArray(value.schemas)) {

    return null;

  }

  const schemas = objects(value.schemas).map((s) => ({
    ...s,
    id: text(s.id),
    title: text(s.title),
    subscribers: objects(s.subscribers).map((x) => ({ ...x, name: text(x.name), email: text(x.email) })),
    versions: objects(s.versions).map((v) => ({ ...v, version: text(v.version) })),
  }));

  return { ...value, schemas };

}

//
// Reads the catalog from the root folder, or from a folder directly inside it.
// @param name - the folder the catalog is in; '' = the root folder itself
// @returns {Promise<CatalogFile | null>} - null if there is no schema catalog
//
export async function loadCatalog(ws: Workspace, name = REGISTRY_FOLDER): Promise<CatalogFile | null> {

  const catalogPath = name ? `${name}/catalog.json` : 'catalog.json';
  const roots = ['', ...(await ws.has(catalogPath) ? [] : (await ws.topFolders()).map((f) => `${f}/`))];

  for (const root of roots) {

    const path = root + catalogPath;

    if (!await ws.has(path)) {

      continue;

    }

    const content = await ws.read(path);
    let catalog: Catalog | null;

    try {

      catalog = parseCatalog(JSON.parse(content));

    } catch (e) {

      throw new Error(`${path} is not valid JSON. ${(e as Error).message}`);

    }

    if (catalog) {

      return { path, root, text: content, catalog };

    }

  }

  return null;

}

//
// The catalog as text, with the indentation and line endings of the original.
//
export function serializeCatalog(catalog: Catalog, original: string): string {

  const indent = /\n([ \t]+)"/.exec(original)?.[1] ?? '\t';
  const out = JSON.stringify(catalog, null, indent) + (/\n$/.test(original) || !original ? '\n' : '');
  return original.includes('\r\n') ? out.replace(/\n/g, '\r\n') : out;

}

//
// Writes the catalog, unless someone else changed it since it was read.
//
export async function saveCatalog(ws: Workspace, file: CatalogFile, catalog: Catalog): Promise<CatalogFile> {

  if (await ws.read(file.path) !== file.text) {

    throw new Error('catalog.json was changed by another program since it was opened. Close and reopen the registry to load the new version, then make your changes again.');

  }

  const content = serializeCatalog(catalog, file.text);
  await ws.write(file.path, content);
  return { ...file, text: content, catalog };

}

//
// Source paths in the catalog that are not files in the folder.
//
export async function findMissing(ws: Workspace, file: CatalogFile): Promise<Set<string>> {

  const paths = [...new Set(file.catalog.schemas.flatMap((s) => s.versions.map((v) => text(v.source_path))))];
  const found = await Promise.all(paths.map((p) => (p ? ws.has(file.root + p) : false)));
  return new Set(paths.filter((_, i) => !found[i]));

}

// ── Checking ───────────────────────────────────────────────
//
// The version whose file an entry points to by mistake, e.g. 2.1.0 for a 3.0.0 entry.
//
export function otherVersion(v: CatalogVersion): string | undefined {

  const inPath = text(v.source_path).split('/').find(isVersion);
  return inPath && inPath !== v.version ? inPath : undefined;

}

//
// @param missing - from findMissing()
//
export function checkCatalog(catalog: Catalog, missing: Set<string>): CatalogIssue[] {

  const out: CatalogIssue[] = [];

  catalog.schemas.forEach((s, schema) => {

    const add = (severity: CatalogIssue['severity'], tab: CatalogTab, message: string, version?: string, fix?: CatalogIssue['fix']) => out.push({ severity, schema, tab, message, version, fix });
    const repeated = (list: string[]) => [...new Set(list.filter((x, i) => x && list.indexOf(x) !== i))];

    // Details
    if (!s.id) {

      add('error', 'details', 'The schema needs an ID');

    } else if (catalog.schemas.findIndex((x) => x.id === s.id) !== schema) {

      add('error', 'details', `Another schema already has the ID “${s.id}”`);

    }

    if (!s.title) {

      add('error', 'details', 'The schema needs a title');

    }

    const highest = highestVersion(s);

    if (s.latest_version && !s.versions.some((v) => v.version === s.latest_version)) {

      add('error', 'versions', `The latest version is set to ${s.latest_version}, which is not in the list`);

    } else if (highest && s.latest_version !== highest) {

      add('warning', 'versions', `${highest} is newer than the version marked as latest (${s.latest_version ?? 'none'})`, highest, 'latest');

    }

    // Versions
    repeated(s.versions.map((v) => v.version)).forEach((v) => add('error', 'versions', `Version ${v} is listed twice`, v));

    for (const v of s.versions) {

      if (!isVersion(v.version)) {

        add('error', 'versions', `“${v.version}” is not a version number like 1.0.0`, v.version); continue;

      }

      const path = text(v.source_path);
      const other = otherVersion(v);

      if (!path) {

        add('warning', 'versions', `${v.version} has no schema file`, v.version, 'fill');

      } else if (missing.has(path)) {

        add('warning', 'versions', `${v.version}: there is no file ${path}`, v.version);

      }

      if (other) {

        add('warning', 'versions', `${v.version} points to the ${other} file`, v.version, 'fill');

      }

      const tag = text(v.git_tag);

      if (tag && !tag.endsWith(`v${v.version}`)) {

        add('warning', 'versions', `${v.version} has the git tag ${tag}`, v.version, 'fill');

      }

      if (v.major && v.major !== majorOf(v.version)) {

        add('warning', 'versions', `${v.version} has the major version ${v.major}, expected ${majorOf(v.version)}`, v.version, 'fill');

      }

      if (v.released && !DATE.test(v.released)) {

        add('error', 'versions', `${v.version}: the release date must be like 2026-01-31`, v.version);

      }

    }

    // Subscribers
    for (const x of s.subscribers) {

      if (!x.name.trim() && !x.email.trim()) {

        add('error', 'subscribers', 'A subscriber is empty: fill it in or remove it');

      } else if (!isEmail(x.email)) {

        add('error', 'subscribers', `${x.name || 'A subscriber'} needs a valid email address`);

      }

    }

    repeated(s.subscribers.map((x) => x.email.toLowerCase())).forEach((e) => add('error', 'subscribers', `${e} is listed twice`));

  });

  return out;

}

// ── Promoting ──────────────────────────────────────────────
//
// The catalog with a new version added, for a schema it has or a new one. The caller writes
// the schema to the version's source_path.
//
export function promote(catalog: Catalog, p: Promotion): Catalog {

  const major = majorOf(p.version);
  const base: CatalogSchema = p.schema === null
    ? { ...p.details, latest_version: p.version, latest_major: major, status: 'stable', deprecated: false, subscribers: [], versions: [] }
    : { ...catalog.schemas[p.schema], ...(catalog.schemas[p.schema].versions.length || catalog.schemas[p.schema].status !== 'draft' ? {} : { status: 'stable' }) };      // its first release
  const d = versionDefaults(catalog, base, p.version);
  const added: CatalogVersion = { version: p.version, major: d.major, url: d.url, source_path: d.source_path, git_tag: d.git_tag,
    released: p.released, deprecated: false, breaking: p.breaking, examples: p.examples ?? [] };

  // Newest first, leaving the order of the others alone.
  const at = base.versions.findIndex((v) => compareVersions(v.version, p.version) < 0);
  const versions = [...base.versions];
  versions.splice(at < 0 ? versions.length : at, 0, added);

  const next: CatalogSchema = { ...base, ...(p.latest || p.schema === null ? { latest_version: p.version, latest_major: major } : {}), subscribers: p.subscribers, versions };
  return { ...catalog, generated: `${today()}T00:00:00Z`,
    schemas: p.schema === null ? [...catalog.schemas, next] : catalog.schemas.map((s, i) => (i === p.schema ? next : s)) };

}

//
// The catalog with a schema that is not released yet.
//
export function addDraft(catalog: Catalog, { id, title, description = '', owner = '', subscribers }: Pick<CatalogSchema, 'id' | 'title' | 'description' | 'owner' | 'subscribers'>): Catalog {

  const entry: CatalogSchema = { id, title, description, owner, status: 'draft', deprecated: false, source_path: `${id}-schemas`, documentation_url: '', subscribers, versions: [] };
  return { ...catalog, generated: `${today()}T00:00:00Z`, schemas: [...catalog.schemas, entry] };

}

//
// The schema in the catalog that a file most likely belongs to: by its ID, by the name of a released
// file, or by its title.
// @param name - of the file
// @returns its place in the catalog; -1 = it is a new one
//
export function schemaLike(catalog: Catalog, name: string, title?: unknown): number {

  const plain = (file: string) => (file.split('/').pop() ?? '').replace(/(\.schema)?\.json$/i, ''), base = plain(name);
  const at = catalog.schemas.findIndex((s) => s.id && (s.id === slug(base) || s.versions.some((v) => plain(text(v.source_path)) === base)));
  return at >= 0 ? at : catalog.schemas.findIndex((s) => !!s.title && typeof title === 'string' && s.title.toLowerCase() === title.trim().toLowerCase());

}

//
// Writes the schema file of a new version and its examples, then the catalog. If any of them cannot
// be saved, all files are put back as they were.
// @param replace     - the user agreed to replace a file that is already there
// @param saveCatalog - saves the catalog with the new version in it
// @param examples    - files that go with it, all in one folder
// @param notes       - another new file, such as the release notes; it never replaces one
//
export async function writeRelease(ws: Workspace, path: string, content: string, replace: boolean, saveCatalog: () => Promise<void>, examples: Example[] = [], notes: Example[] = []): Promise<void> {

  const files = [{ path, content }, ...examples, ...notes];
  const folder = examples[0]?.path.slice(0, examples[0].path.lastIndexOf('/'));
  const others = folder ? (await ws.list(folder)).filter((n) => !examples.some((x) => x.path.toLowerCase() === `${folder}/${n}`.toLowerCase())) : [];

  if (others.length) {

    throw new Error(`${folder} already has files that are not part of this release, such as ${others[0]}. Remove them, or choose another version.`);

  }

  // Looked up now, as a file may have appeared since the dialog last checked. A file that is there
  // but cannot be read stops everything here, before anything is changed.
  const before: (string | null)[] = [];

  for (const f of files) {

    before.push(await ws.has(f.path) ? await ws.read(f.path) : null);

  }

  const own = before.findIndex((x, i) => x !== null && i > examples.length);

  if (own >= 0) {

    throw new Error(`${files[own].path} is there already, so it is not replaced. Nothing was released.`);

  }

  const taken = before.findIndex((x) => x !== null);

  if (taken >= 0 && !replace) {

    throw new Error(`${files[taken].path} already exists. Tick the box to replace it, or choose another version.`);

  }

  try {

    await ws.writeAll(files);
    await saveCatalog();

  } catch (e) {

    // Every file goes back to how it was, even if one of them cannot.
    await Promise.allSettled(files.map((f, i) => (before[i] === null ? ws.remove(f.path) : ws.write(f.path, before[i]))));
    throw e;

  }

}

// ── What needs attention ───────────────────────────────────
// Issues that are solved together, with the correction if there is one.
export interface Attention {
  schema:   number;               // index in catalog.schemas
  severity: CatalogIssue['severity'];
  tab:      CatalogTab;
  version?: string;
  messages: string[];
  fix?:     CatalogIssue;         // give this to the correction
}

//
// The issues as a list of things to do: what one correction solves is one item.
// @returns {Attention[]} - errors first; making a version the latest comes last, and can be done only
//                          once that version has no other problems
//
export function needsAttention(issues: CatalogIssue[]): Attention[] {

  const out: Attention[] = [];

  for (const i of issues) {

    const same = i.fix === 'fill' ? out.find((a) => a.fix?.fix === 'fill' && a.schema === i.schema && a.version === i.version) : undefined;

    if (same) {

      same.messages.push(i.message);

    } else {

      out.push({ schema: i.schema, severity: i.severity, tab: i.tab, version: i.version, messages: [i.message], fix: i.fix && i });

    }

  }

  const rank = (a: Attention) => (a.severity === 'error' ? 0 : a.fix?.fix === 'latest' ? 2 : 1);
  const broken = (a: Attention) => out.some((x) => x !== a && x.schema === a.schema && x.version === a.version);
  return [...out].sort((a, b) => rank(a) - rank(b)).map((a) => (a.fix?.fix === 'latest' && broken(a) ? { ...a, fix: undefined } : a));

}
