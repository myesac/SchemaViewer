// ----------------------------------------------------------------------------------
//  Name:    schema-rename.ts
//  Author:  Mark Casey
//
//  Purpose: What else has to change when a schema in the registry gets another ID or folder: its change
//           requests move to the new folder, links to them are corrected, and the record of what its
//           subscribers were told goes along. All of it is saved with the catalog, or nothing.
//
//  Exported API:
//   • FolderMove, RenamePlan       → interfaces
//   • renamed()                    → { from, to }[]
//   • planRename()                 → Promise<RenamePlan>
//   • saveRename()                 → Promise<string[]>
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { ANNOUNCED_FILE } from './config';
import { relinkFolder } from './md-links';
import { besideCatalog } from './notices';
import { joinPath, type Places } from './places';
import type { Catalog, CatalogFile, CatalogSchema } from './registry';
import { schemaTypes } from './schema-types';
import type { Workspace } from './workspace';
import { writeTexts, type TextChange } from './write-texts';

// ── Types ──────────────────────────────────────────────────
// The paths are in the root folder; the files are inside "from".
export interface FolderMove { from: string; to: string; files: string[] }

export interface RenamePlan {
  moves:   FolderMove[];
  texts:   Record<string, string>; // the files that move and get other links, by their new path
  changes: TextChange[];           // the files that stay where they are
}

// ── Which schemas ──────────────────────────────────────────
//
// The schemas with another ID or folder. An edited schema keeps the lists that were not edited, which tells it
// from a new one.
//
export function renamed(before: Catalog, after: Catalog): { from: string; to: string }[] {

  const same = (a: CatalogSchema, b: CatalogSchema) => a.versions === b.versions || a.subscribers === b.subscribers || (!!a.source_path && a.source_path === b.source_path);

  return before.schemas.flatMap((old) => {

    const now = after.schemas.some((s) => s === old) ? undefined : after.schemas.find((s) => same(old, s));
    return now && old.id && now.id && (now.id !== old.id || now.source_path !== old.source_path) ? [{ from: old.id, to: now.id }] : [];

  });

}

// ── Planning ───────────────────────────────────────────────
// All files in a folder, with the folders in it.
async function filesIn(ws: Workspace, folder: string): Promise<string[]> {

  const inside = await (await ws.folder(folder))?.topFolders() ?? [];
  return [...await ws.list(folder), ...(await Promise.all(inside.map(async (d) => (await filesIn(ws, joinPath(folder, d))).map((f) => `${d}/${f}`)))).flat()];

}

//
// Nothing is written yet.
// @throws when the new name is taken, or the record of what was announced cannot be read
//
export async function planRename(ws: Workspace, file: CatalogFile, places: Places, after: Catalog): Promise<RenamePlan> {

  const ids = renamed(file.catalog, after), plan: RenamePlan = { moves: [], texts: {}, changes: [] };

  if (!ids.length) {

    return plan;

  }

  const old = schemaTypes(file.catalog, places), now = schemaTypes(after, places), at = (path: string) => joinPath(file.root, path);

  for (const { from, to } of ids) {

    const a = old.find((t) => t.id === from), b = now.find((t) => t.id === to);

    // The folder of the schema in the settings is chosen there.
    if (!a || !b || a.main || b.main || a.candidates === b.candidates) {

      continue;

    }

    const files = await filesIn(ws, at(a.candidates));

    if (files.length && (await filesIn(ws, at(b.candidates))).length) {

      throw new Error(`There is a folder ${at(b.candidates)} already, so the change requests of “${from}” cannot go there. Choose another folder.`);

    }

    if (files.length) {

      plan.moves.push({ from: at(a.candidates), to: at(b.candidates), files });

    }

  }

  const relink = (text: string, path: string) => plan.moves.reduce((t, m) => relinkFolder(t, path, m.from, m.to), text);

  if (plan.moves.length) {

    const folders = [...new Set(old.map((t) => at(t.released)))];
    const all = [...new Set((await Promise.all(folders.map(async (d) => (await filesIn(ws, d)).map((f) => joinPath(d, f))))).flat())].filter((f) => /\.md$/i.test(f));

    for (const path of all) {

      const before = await ws.read(path), text = relink(before, path), move = plan.moves.find((m) => path.startsWith(`${m.from}/`));

      if (text !== before && move) {

        plan.texts[move.to + path.slice(move.from.length)] = text;

      } else if (text !== before) {

        plan.changes.push({ path, before, after: text });

      }

    }

  }

  const record = besideCatalog(file, ANNOUNCED_FILE);

  if (await ws.has(record)) {

    const before = await ws.read(record), value = JSON.parse(before) as { schemas?: Record<string, unknown> }, name = (id: string) => ids.find((x) => x.from === id)?.to ?? id;

    if (value.schemas && ids.some((x) => x.from !== x.to && Object.hasOwn(value.schemas!, x.from))) {

      const schemas = Object.fromEntries(Object.entries(value.schemas).map(([id, x]) => [name(id), x] as const).sort(([a], [b]) => (a < b ? -1 : 1)));
      plan.changes.push({ path: record, before, after: `${JSON.stringify({ ...value, schemas }, null, 2)}\n` });

    }

  }

  return plan;

}

// ── Saving ─────────────────────────────────────────────────
// The folders of files, the deepest first.
const foldersOf = ({ from, files }: FolderMove) => [...new Set(files.flatMap((f) => f.split('/').slice(0, -1).map((_, i, all) => joinPath(from, ...all.slice(0, i + 1))))), from].sort((a, b) => b.split('/').length - a.split('/').length);

//
// Copies the files, saves the catalog, and only then removes the old files.
// @param saveCatalog - saves the catalog with the new ID
// @returns the paths of everything that changed, without the catalog
// @throws when something cannot be written; all files are then as they were
//
export async function saveRename(ws: Workspace, { moves, texts, changes }: RenamePlan, saveCatalog: () => Promise<void>): Promise<string[]> {

  const made: string[] = [], old = moves.flatMap((m) => m.files.map((f) => joinPath(m.from, f)));
  let written = false;

  try {

    for (const m of moves) {

      for (const f of m.files) {

        const path = joinPath(m.to, f);
        made.push(path);
        await ws.copy(joinPath(m.from, f), path);

        if (Object.hasOwn(texts, path)) {

          await ws.write(path, texts[path]);

        }

      }

    }

    await writeTexts(ws, changes);
    written = true;
    await saveCatalog();

  } catch (e) {

    await Promise.allSettled(made.map((path) => ws.remove(path)));

    if (written) {

      await writeTexts(ws, changes.map((c) => ({ path: c.path, before: c.after, after: c.before })));

    }

    await clear(ws, moves.map((m) => ({ ...m, from: m.to })));
    throw e;

  }

  const left = (await Promise.allSettled(old.map((path) => ws.remove(path)))).flatMap((r, i) => (r.status === 'rejected' ? [old[i]] : []));
  await clear(ws, moves);

  if (left.length) {

    throw new Error(`Everything is saved in the new place, but these old files could not be removed: ${left.join(', ')}. Delete them yourself, as the new folder has a copy.`);

  }

  return [...old, ...made, ...changes.map((c) => c.path)];

}

// Removes folders that are empty now. One that still has a file is refused by the browser, and stays.
async function clear(ws: Workspace, moves: FolderMove[]): Promise<void> {

  for (const folder of moves.flatMap(foldersOf)) {

    await ws.remove(folder).catch(() => undefined);

  }

}
