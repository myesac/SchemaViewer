// ----------------------------------------------------------------------------------
//  Name:    schema-folder.ts
//  Author:  Mark Casey
//
//  Purpose: The folder that schemas to check with are chosen from, when it is not the one the data
//           is in.
//
//  Exported API:
//   • FolderPart                   → interface
//   • findDefaultFolder()          → Promise<Workspace | null>
//   • folderLabel()                → Promise<string>
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { DEFAULT_SCHEMA_FOLDER } from './config';
import { Workspace } from './workspace';

// ── Types ──────────────────────────────────────────────────
// A place to look: a folder the browser may read, and where in it the repository starts.
export interface FolderPart { ws: Workspace; root: string }

// ── Folder ─────────────────────────────────────────────────
//
// The usual folder for schemas, in the first of these that has it.
//
export async function findDefaultFolder(places: FolderPart[]): Promise<Workspace | null> {

  for (const { ws, root } of places) {

    const dir = await ws.folder(root + DEFAULT_SCHEMA_FOLDER);

    if (dir) {

      return dir;

    }

  }

  return null;

}

//
// How a folder is shown: with the folders above it when they are known, as several folders can have
// the same name.
//
export async function folderLabel(ws: Workspace, places: FolderPart[]): Promise<string> {

  for (const place of places) {

    const inside = await place.ws.root.resolve(ws.root);

    if (inside?.length) {

      const path = inside.join('/');
      return path.startsWith(place.root) ? path.slice(place.root.length) : path;

    }

  }

  return ws.name;

}
