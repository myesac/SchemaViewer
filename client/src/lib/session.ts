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
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { TEMPLATES } from './templates';
import type { Draft } from './drafts';

// ── Types ──────────────────────────────────────────────────
const SESSION_KEY = 'schema-explorer.session.v1';
// path: the file in the open folder (relative), when the document has been saved there.
export interface Doc { path?: string; name: string }
export type SideTab = 'inspector' | 'help' | 'files' | 'git';
export interface Session {
  schemaText: string; dataText: string; draft: Draft; doc: Doc; savedText: string; theme: 'dark' | 'light'; helpOpen: boolean;
  sideTab?: SideTab; dataPath?: string; dataSaved?: string; mode?: 'design' | 'split' | 'code'; dataOpen?: boolean; designView?: 'tree' | 'diagram';
}

const pretty = (v: unknown) => JSON.stringify(v, null, 2);

// ── Load and save ──────────────────────────────────────────
function defaultSession(): Session {

  const t = TEMPLATES.find((x) => x.id === 'person')!;
  return { schemaText: pretty(t.build('2020-12')), dataText: pretty(t.sample), draft: '2020-12', doc: { name: 'Untitled' }, savedText: '', theme: 'dark', helpOpen: true };

}

export function loadSession(): Session {

  try {

    const s: Session = { ...defaultSession(), ...JSON.parse(localStorage.getItem(SESSION_KEY) ?? '{}') };
    // Sessions from the server-library era identified documents by id.
    s.doc = { name: s.doc?.name ?? 'Untitled', path: s.doc?.path };
    return s;

  } catch {

    return defaultSession();

  }

}

//
// Saves the session. If storage is full (usually a very large data document) it keeps
// the schema and drops the data.
//
export function saveSession(session: Session): 'ok' | 'schema-only' | 'failed' {

  try {

    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    return 'ok';

  } catch {

    try {

      localStorage.setItem(SESSION_KEY, JSON.stringify({ ...session, dataText: '' }));
      return 'schema-only';

    } catch (e) {

      console.error('Autosave failed:', e);
      return 'failed';

    }

  }

}
