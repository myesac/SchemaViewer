// ----------------------------------------------------------------------------------
//  Name:    candidates.ts
//  Author:  Mark Casey
//
//  Purpose: The change requests (SCR files) in the change candidates folder, grouped by the schema
//           version they are for.
//
//  Exported API:
//   • Candidate, CandidateGroup    → interfaces
//   • parseCandidate()             → Candidate
//   • sectionOf(), askedIn()       → string
//   • readCandidates()             → Promise<CandidateGroup[] | null>
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { CANDIDATE_FILE } from './config';
import { compareVersions, isVersion } from './registry';
import type { Workspace } from './workspace';

// ── Types ──────────────────────────────────────────────────
export interface Candidate {
  id:       string;                // SCR-004
  folder:   string;                // the folder it is in: a version, "unassigned" or "closed"
  file:     string;
  title:    string;
  status:   string;                // as written, e.g. "Approved with changes"; '' = none
  priority: string;
  breaking: string;
  text:     string;                // the whole file
}

// For a version the requests are checked against its schema; the open ones have no version yet.
export interface CandidateGroup {
  folder: string;
  kind:   'version' | 'open' | 'closed';
  items:  Candidate[];
}

// ── Constants ──────────────────────────────────────────────
const CLOSED = 'closed';

// ── One file ───────────────────────────────────────────────
//
// Reads "- **Name:** value" at the top of the file; the value can go on in indented lines.
//
function fieldOf(text: string, name: string): string {

  const m = new RegExp(`^- \\*\\*${name}:?\\*\\*:? *(.*(?:\\n {2,}\\S.*)*)`, 'mi').exec(text);
  return m ? m[1].replace(/\s*\n\s*/g, ' ').replace(/\*\*/g, '').trim() : '';

}

export function parseCandidate(text: string, folder: string, file: string): Candidate {

  const plain = text.replace(/\r\n/g, '\n'), id = /^SCR-\d+/i.exec(file)![0].toUpperCase();
  const heading = /^# +(.+)$/m.exec(plain)?.[1] ?? '';

  return {
    id, folder, file, text: plain,
    title: heading.replace(/^SCR-\d+\s*[—–:-]*\s*/i, '').trim() || file.replace(/^SCR-\d+-?|\.md$/gi, '').replace(/-/g, ' '),
    status: fieldOf(plain, 'Status'), priority: fieldOf(plain, 'Priority'), breaking: fieldOf(plain, 'Breaking\\?'),
  };

}

//
// The text under a "## " heading, which can have a note in brackets after the name; '' if there is none.
//
export function sectionOf(text: string, name: string): string {

  for (const part of text.split(/^## +/m).slice(1)) {

    const end = part.indexOf('\n');

    if (part.slice(0, end).split('(')[0].trim().toLowerCase() === name) {

      return part.slice(end + 1).replace(/\n---\s*$/, '').trim();

    }

  }

  return '';

}

// What a request asks for. Its heading differs between questions and older and newer proposals.
export const askedIn = (text: string) => ['what', 'proposal', 'question'].map((name) => sectionOf(text, name)).find(Boolean) ?? '';

// ── The folder ─────────────────────────────────────────────
const numberOf = (c: Candidate) => Number(c.id.slice(4));
const rank = (g: CandidateGroup) => ({ version: 0, open: 1, closed: 2 })[g.kind];

//
// The newest version first, then the requests without a version, then the closed ones.
// @param path - the change candidates folder, in the root folder
// @returns null when there is no such folder
//
export async function readCandidates(ws: Workspace, path: string): Promise<CandidateGroup[] | null> {

  const dir = await ws.folder(path);

  if (!dir) {

    return null;

  }

  const groups = await Promise.all((await dir.topFolders()).map(async (folder): Promise<CandidateGroup> => {

    const files = (await dir.list(folder)).filter((f) => CANDIDATE_FILE.test(f));
    const items = await Promise.all(files.map(async (f) => parseCandidate(await dir.read(`${folder}/${f}`), folder, f)));
    return { folder, kind: isVersion(folder) ? 'version' : folder.toLowerCase() === CLOSED ? 'closed' : 'open', items: items.sort((a, b) => numberOf(a) - numberOf(b)) };

  }));

  return groups.filter((g) => g.items.length).sort((a, b) => rank(a) - rank(b) || compareVersions(b.folder, a.folder) || a.folder.localeCompare(b.folder));

}
