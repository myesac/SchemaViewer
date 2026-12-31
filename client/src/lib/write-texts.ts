// ----------------------------------------------------------------------------------
//  Name:    write-texts.ts
//  Author:  Mark Casey
//
//  Purpose: Changes several files together: all of them, or none.
//
//  Exported API:
//   • TextChange                   → interface
//   • writeTexts()                 → Promise<void>
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { Workspace } from './workspace';

// ── Types ──────────────────────────────────────────────────
export interface TextChange { path: string; before: string; after: string }

// ── Writing ────────────────────────────────────────────────
//
// @throws when a file is no longer what it was, before anything is changed; or when one cannot be
//         written, after the others have been put back
//
export async function writeTexts(ws: Workspace, changes: TextChange[]): Promise<void> {

  for (const c of changes) {

    if (await ws.read(c.path) !== c.before) {

      throw new Error(`${c.path} was changed by something else in the meantime. Nothing was saved. Check the files again first.`);

    }

  }

  try {

    await ws.writeAll(changes.map((c) => ({ path: c.path, content: c.after })));

  } catch (e) {

    const back = await Promise.allSettled(changes.map((c) => ws.write(c.path, c.before)));
    // A file that could not be written cannot be put back either, but it still has its old text.
    const now = await Promise.all(changes.map((c) => ws.read(c.path).catch(() => null)));
    const wrong = changes.filter((c, i) => back[i].status === 'rejected' && now[i] !== c.before).map((c) => c.path);
    throw new Error(`The files could not be saved: ${(e as Error).message}. ${wrong.length ? `Look at these files, as they may be changed: ${wrong.join(', ')}` : 'All files are as they were.'}`, { cause: e });

  }

}
