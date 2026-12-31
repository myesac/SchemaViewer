// ----------------------------------------------------------------------------------
//  Name:    use-registry.ts
//  Author:  Mark Casey
//
//  Purpose: The remembered ADF registry folder and its catalog: loads the catalog when
//           the folder is available, and saves changes to it.
//
//  Exported API:
//   • RegistryState                 → type
//   • useRegistry()                 → RegistryState
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useCallback, useEffect, useState } from 'react';
import { findMissing, loadCatalog, saveCatalog, type Catalog, type CatalogFile } from '../lib/registry';
import { Workspace } from '../lib/workspace';
import { useWorkspace } from './use-workspace';

export type RegistryState = ReturnType<typeof useRegistry>;

const nothing = () => undefined;

// @param name - the folder with the catalog, in the root folder
export function useRegistry(notify: (text: string, kind?: 'ok' | 'err') => void, name: string) {

  const folder = useWorkspace(notify, nothing, 'registry');
  const { workspace: ws, wsReady, switchFolder } = folder;
  const [file, setFile] = useState<CatalogFile | null>();       // undefined while loading, null = no catalog
  const [missing, setMissing] = useState<Set<string>>(new Set());
  const [error, setError] = useState('');

  const reload = useCallback(async () => {

    if (!ws || !wsReady) {

      return;

    }

    try {

      const f = await loadCatalog(ws, name);
      setMissing(f ? await findMissing(ws, f) : new Set());
      // The same object when nothing changed, so edits in progress are kept.
      setFile((old) => (old && f && old.text === f.text && old.path === f.path ? old : f)); setError('');

    } catch (e) {

      setFile(null); setError((e as Error).message);

    }

  }, [ws, wsReady, name]);

  useEffect(() => {

    setFile(undefined); reload();

  }, [reload]);

  //
  // Writes the catalog; throws if it cannot.
  //
  const save = async (catalog: Catalog) => {

    if (!ws || !file) {

      throw new Error('The registry is not open');

    }

    const saved = await saveCatalog(ws, file, catalog);
    setFile(saved);
    setMissing(await findMissing(ws, saved));

  };

  return {
    name, ws, file, missing, error, reload, save,
    ready:       wsReady,
    needsAccess: folder.wsNeedsAccess,
    choose:      folder.openFolder,
    reconnect:   folder.reconnectFolder,
    // Uses the folder already open in the app as the registry folder too.
    use: (other: Workspace) => switchFolder(new Workspace(other.root, false)),
  };

}
