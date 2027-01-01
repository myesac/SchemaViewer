// ----------------------------------------------------------------------------------
//  Name:    use-map.ts
//  Author:  Mark Casey
//
//  Purpose: What the map of the registry shows: the change requests of every schema as they are on
//           disk, and whether the version that is chosen is on GitHub.
//
//  Exported API:
//   • useMapData()                 → { types, error }
//   • useSent()                    → boolean | undefined
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useState } from 'react';
import { INDEX_FILE } from '../lib/candidate-index';
import { readTicks } from '../lib/candidate-marks';
import { readCandidates } from '../lib/candidates';
import { TICKS_FILE } from '../lib/config';
import { GitRepo } from '../lib/git/git';
import { joinPath, type Places } from '../lib/places';
import type { CatalogFile } from '../lib/registry';
import type { TypeRequests } from '../lib/schema-map';
import { schemaTypes } from '../lib/schema-types';
import type { Workspace } from '../lib/workspace';

// ── Hooks ──────────────────────────────────────────────────
//
// @param file   - the catalog as it is on disk
// @param active - the map is on screen; the files are read again every time it is
// @returns types is null until everything is read
//
export function useMapData(ws: Workspace | null, file: CatalogFile, places: Places, active: boolean) {

  const [types, setTypes] = useState<TypeRequests[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {

    let live = true;

    if (!ws || !active) {

      return;

    }

    const problems: string[] = [];

    Promise.all(schemaTypes(file.catalog, places).map(async (type): Promise<TypeRequests> => {

      const folder = joinPath(file.root, type.candidates), index = joinPath(folder, INDEX_FILE), schema = file.catalog.schemas.find((s) => s.id === type.id);

      try {

        const [groups, marks, text] = await Promise.all([readCandidates(ws, folder), readTicks(ws, joinPath(folder, TICKS_FILE)), ws.has(index).then((yes) => (yes ? ws.read(index) : ''))]);
        return { type, schema, groups: groups ?? [], marks: marks ?? {}, index: text };

      } catch (e) {

        // The schemas and versions can be shown without the requests.
        problems.push((e as Error).message);
        return { type, schema, groups: [], marks: {}, index: '' };

      }

    })).then((all) => {

      if (live) {

        setTypes(all); setError(problems.join(' '));

      }

    });

    return () => {

      live = false;

    };

  }, [ws, file, places, active]);

  return { types, error };

}

//
// @param path - of the schema file of a version, in the root folder; '' = no version is chosen
// @returns undefined while that is not known, or when there is no git repository on GitHub
//
export function useSent(ws: Workspace | null, root: string, path: string): boolean | undefined {

  const [sent, setSent] = useState<{ path: string; yes?: boolean }>({ path: '' });

  useEffect(() => {

    let live = true;

    const look = async () => {

      // The repository can be a folder inside the root folder.
      const repo = new GitRepo((await ws!.folder(root) ?? ws!).root), yes = await repo.isRepo() ? await repo.isSent(path.slice(root.length)) : undefined;

      if (live) {

        setSent({ path, yes });

      }

    };

    if (ws && path) {

      look().catch(() => live && setSent({ path }));

    }

    return () => {

      live = false;

    };

  }, [ws, root, path]);

  return sent.path === path ? sent.yes : undefined;

}
