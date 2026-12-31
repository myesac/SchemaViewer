// ----------------------------------------------------------------------------------
//  Name:    last-files.ts
//  Author:  Mark Casey
//
//  Purpose: Remembers which files were checked together last, for each folder, in this browser.
//
//  Exported API:
//   • LastFiles                    → interface
//   • folderOf()                   → string
//   • loadLast(), saveLast()       → what was checked last in a folder
//   • tickedAgain()                → string[]
// ----------------------------------------------------------------------------------

// ── Types ──────────────────────────────────────────────────
export interface LastFiles {
  files:   string[];                   // paths
  folders: string[];                   // folders of which every file was ticked
  schema:  string;                     // its id in the list of schemas
}

// ── Constants ──────────────────────────────────────────────
const KEY = 'schema-explorer.check-files.v1';

// ── Ticks ──────────────────────────────────────────────────
export const folderOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')));

//
// The files to tick this time: the same ones as far as they still exist, and what is new in a
// folder that was ticked completely.
//
export const tickedAgain = (last: LastFiles, all: string[]) => all.filter((p) => last.files.includes(p) || last.folders.includes(folderOf(p)));

// ── Load and save ──────────────────────────────────────────
function load(): Record<string, LastFiles> {

  try {

    const all: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return typeof all === 'object' && all && !Array.isArray(all) ? all as Record<string, LastFiles> : {};

  } catch {

    return {};

  }

}

export function loadLast(folder: string): LastFiles | null {

  const all = load(), last = Object.hasOwn(all, folder) ? all[folder] : null;
  return Array.isArray(last?.files) && Array.isArray(last.folders) ? last : null;

}

//
// @param all - every data file in the folder
//
export function saveLast(folder: string, files: string[], all: string[], schema: string): void {

  const ticked = new Set(files);
  const partly = new Set(all.filter((p) => !ticked.has(p)).map(folderOf));
  const folders = [...new Set(files.map(folderOf))].filter((d) => !partly.has(d));

  try {

    localStorage.setItem(KEY, JSON.stringify({ ...load(), [folder]: { files, folders, schema } satisfies LastFiles }));

  } catch { /* storage is full or blocked: it is just not remembered */ }

}
