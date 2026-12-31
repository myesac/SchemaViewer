// ----------------------------------------------------------------------------------
//  Name:    session.ts
//  Author:  Mark Casey
//
//  Purpose: The editing session kept in localStorage so a reload restores the work.
//
//  Exported API:
//   • Doc                           → interface
//   • SideTab                       → type
//   • Session                       → interface
//   • loadSession()                 → Session
//   • saveSession()                 → 'ok' | 'schema-only' | 'failed'
//   • clearSession()               → void
//   • emptySchema(), isEmptySchema() → the state before a schema is chosen
//   • nothingOpen()                 → boolean
//   • rememberedList()              → string | undefined
//   • rememberList()                → void
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { TEMPLATES } from './templates';
import { draftUri, type Draft } from './drafts';

// ── Types ──────────────────────────────────────────────────
const SESSION_KEY = 'schema-explorer.session.v1';
// A file in another folder: how that folder is shown, and the path inside it.
export interface OutsideFile { folder: string; path: string }

// path: the file in the open folder (relative), when the document has been saved there.
// released: a schema version opened from the ADF registry. It has no path, so Save asks for a new file
// instead of changing the released one.
// from: the main file whose airline files the schema was made from; see airline-files.ts.
// outside: the file, when it is in a folder that is not the open one.
export interface Doc { path?: string; name: string; released?: { schema: string; version: string; path: string }; from?: string; outside?: OutsideFile }
export type SideTab = 'inspector' | 'help' | 'files' | 'git';
export interface Session {
  schemaText: string; dataText: string; draft: Draft; doc: Doc; savedText: string; theme: 'dark' | 'light'; helpOpen: boolean;
  sideTab?: SideTab; dataPath?: string; dataSaved?: string; designOpen?: boolean; dataOpen?: boolean; designView?: 'tree' | 'diagram';
  dataList?: string;              // the list whose entries are checked; '' = the whole document, not set = work it out
  dataReload?: boolean;           // the data was too large to keep: read it from dataPath again
}

// Data files larger than this are read from the folder again, not kept in the browser (which holds about 5 MB).
const LARGE = 500_000;
const LISTS_KEY = 'schema-explorer.lists.v1';

const pretty = (v: unknown) => JSON.stringify(v, null, 2);

// ── Load and save ──────────────────────────────────────────
function defaultSession(): Session {

  const schemaText = emptySchema('2020-12');
  return { schemaText, dataText: '', draft: '2020-12', doc: { name: 'Untitled' }, savedText: schemaText, dataSaved: '', theme: 'dark', helpOpen: true };

}

// The example that earlier versions opened with.
function example() {

  const t = TEMPLATES.find((x) => x.id === 'person')!;
  return { schemaText: pretty(t.build('2020-12')), dataText: pretty(t.sample) };

}

//
// The text of a schema without any rules: the state before a schema is chosen or created.
//
export const emptySchema = (draft: Draft): string => pretty({ $schema: draftUri(draft) });

//
// True for a schema value that has no rules yet.
//
export const isEmptySchema = (v: unknown): boolean => typeof v === 'object' && v !== null && !Array.isArray(v) && Object.keys(v).every((k) => k === '$schema');

//
// True when there is nothing to go back to: no files, and only an empty document or the example.
//
export function nothingOpen(s: Session): boolean {

  const e = example();
  return !s.doc.path && !s.doc.released && !s.doc.outside && !s.dataPath
    && (s.schemaText === emptySchema(s.draft) || s.schemaText === e.schemaText) && (!s.dataText.trim() || s.dataText === e.dataText);

}

export function loadSession(): Session {

  try {

    const sample = example();
    const s: Session = { ...defaultSession(), ...JSON.parse(localStorage.getItem(SESSION_KEY) ?? '{}') };
    // Sessions from the server-library era identified documents by id.
    s.doc = { name: s.doc?.name ?? 'Untitled', path: s.doc?.path, released: s.doc?.released, from: s.doc?.from, outside: s.doc?.outside };

    // Earlier versions stored the untouched sample as unsaved.
    if (!s.doc.path && s.schemaText === sample.schemaText) {

      s.savedText = s.schemaText;

    }

    if (!s.dataPath && s.dataText === sample.dataText) {

      s.dataSaved = s.dataText;

    }

    // Earlier versions stored the text with the file's own line endings.
    const plain = (t?: string) => t?.replace(/\r\n/g, '\n') ?? '';
    s.schemaText = plain(s.schemaText); s.savedText = plain(s.savedText);
    s.dataText = plain(s.dataText); s.dataSaved = plain(s.dataSaved);
    return s;

  } catch {

    return defaultSession();

  }

}

//
// Saves the session. A large data file without changes is left out, to be read from the folder
// again. If storage is full it keeps the schema and drops the data.
//
export function saveSession(session: Session): 'ok' | 'schema-only' | 'failed' {

  const withoutData = { ...session, dataText: '', dataSaved: '', dataReload: !!session.dataPath };
  const onDisk = !!session.dataPath && session.dataText.length > LARGE && session.dataText === session.dataSaved;

  try {

    localStorage.setItem(SESSION_KEY, JSON.stringify(onDisk ? withoutData : session));
    return 'ok';

  } catch {

    try {

      localStorage.setItem(SESSION_KEY, JSON.stringify(withoutData));
      return 'schema-only';

    } catch (e) {

      console.error('Autosave failed:', e);
      return 'failed';

    }

  }

}

export const clearSession = () => localStorage.removeItem(SESSION_KEY);

// ── Lists ──────────────────────────────────────────────────
// Which list each schema describes one entry of, so opening the schema again checks the same list.
const readLists = (): Record<string, string> => {

  try {

    return JSON.parse(localStorage.getItem(LISTS_KEY) ?? '{}');

  } catch {

    return {};

  }

};

//
// @param schema - the schema's file path, or "registry:<id>"
//
export const rememberedList = (schema: string): string | undefined => readLists()[schema];

export function rememberList(schema: string, listId: string): void {

  try {

    localStorage.setItem(LISTS_KEY, JSON.stringify({ ...readLists(), [schema]: listId }));

  } catch { /* storage is full: the choice is just not remembered */ }

}
