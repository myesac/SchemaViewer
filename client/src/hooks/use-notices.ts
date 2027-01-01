// ----------------------------------------------------------------------------------
//  Name:    use-notices.ts
//  Author:  Mark Casey
//
//  Purpose: For every schema in the registry, what its subscribers were not told yet.
//
//  Exported API:
//   • Notices                      → type
//   • useNotices()                 → Notices
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useCallback, useEffect, useRef, useState } from 'react';
import { loadNotice, newFolders, type Change } from '../lib/notices';
import type { CatalogFile } from '../lib/registry';
import type { Workspace } from '../lib/workspace';

// ── Types ──────────────────────────────────────────────────
export type Notices = ReturnType<typeof useNotices>;

// ── Hook ───────────────────────────────────────────────────
//
// @param file   - the catalog as it is on disk
// @param active - the page is on screen; the files are read again every time it is
//
export function useNotices(ws: Workspace | null, file: CatalogFile, active: boolean) {

  const [pending, setPending] = useState<Record<string, Change[]>>({});       // by the ID of the schema
  const [folders, setFolders] = useState<string[]>([]);                       // not in the catalog yet
  const [error, setError] = useState('');
  const run = useRef(0);

  const reload = useCallback(async () => {

    const me = ++run.current;

    if (!ws) {

      return;

    }

    try {

      const found = await Promise.all(file.catalog.schemas.map(async (s) => [s.id, (await loadNotice(ws, file, s)).changes] as const));
      const more = await newFolders(ws, file, file.catalog);

      if (me === run.current) {

        setPending(Object.fromEntries(found)); setFolders(more); setError('');

      }

    } catch (e) {

      if (me === run.current) {

        setPending({}); setError((e as Error).message);

      }

    }

  }, [ws, file]);

  useEffect(() => {

    if (active) {

      reload();

    }

  }, [active, reload]);

  return { pending, folders, error, reload };

}
