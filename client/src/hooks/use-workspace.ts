// ----------------------------------------------------------------------------------
//  Name:    use-workspace.ts
//  Author:  Mark Casey
//
//  Purpose: State and actions for the open local folder: open, reconnect after a
//           reload, refresh, and asking for a folder when one is needed.
//
//  Exported API:
//   • useWorkspace()                → { workspace, wsFiles, … }
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useState } from 'react';
import { forgetWorkspace, openWorkspace, reconnect, rememberWorkspace, restoreWorkspace, type FolderKey, type Workspace, type WorkspaceFile } from '../lib/workspace';
import { count } from '../lib/text';

//
// @param notify   - shows a message to the user
// @param onOpened - called after the user opens a folder
// @param key      - which remembered folder this is
//
export function useWorkspace(notify: (text: string, kind?: 'ok' | 'err') => void, onOpened: () => void, key: FolderKey = 'workspace') {

  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [wsNeedsAccess, setWsNeedsAccess] = useState(false);
  const [wsFiles, setWsFiles] = useState<WorkspaceFile[]>([]);
  const wsReady = workspace !== null && !wsNeedsAccess;

  const adoptWorkspace = (ws: Workspace, granted: boolean) => {

    setWorkspace(ws); setWsNeedsAccess(!granted); setWsFiles(granted ? [...ws.files] : []);

  };

  useEffect(() => {

    restoreWorkspace(key).then((r) => r && adoptWorkspace(r.workspace, r.granted));

  }, [key]);

  const openFolder = async (): Promise<Workspace | null> => {

    try {

      const ws = await openWorkspace(key);

      if (ws) {

        adoptWorkspace(ws, true); onOpened();
        notify(key === 'registry' ? `Root folder: “${ws.name}”` : key === 'schemas' ? `Schemas from “${ws.name}”` : `Opened “${ws.name}” · ${count(ws.files.length, 'JSON file')}`);

      }

      return ws;

    } catch (e) {

      notify((e as Error).message, 'err'); return null;

    }

  };

  // Makes a folder picked elsewhere (the save dialog) the open one.
  const switchFolder = async (ws: Workspace) => {

    await rememberWorkspace(ws, key);
    adoptWorkspace(ws, true);

  };

  const forgetFolder = async () => {

    await forgetWorkspace(key);
    setWorkspace(null); setWsNeedsAccess(false); setWsFiles([]);

  };

  const reconnectFolder = async () => {

    if (!workspace) {

      return;

    }

    try {

      if (await reconnect(workspace)) {

        adoptWorkspace(workspace, true);

      } else {

        notify(`The browser did not allow access to “${workspace.name}”.`, 'err');

      }

    } catch (e) {

      const gone = (e as Error).name === 'NotFoundError';
      notify(gone ? `“${workspace.name}” was moved or deleted. Open the folder again.` : (e as Error).message, 'err');

    }

  };

  const refreshFiles = async () => {

    if (workspace && wsReady) {

      try {

        setWsFiles([...await workspace.scan()]);

      } catch (e) {

        notify((e as Error).message, 'err');

      }

    }

  };

  // A usable folder: the open one, or ask the user to pick one. null if they cancel.
  const ensureFolder = async (): Promise<Workspace | null> => {

    if (workspace && wsReady) {

      return workspace;

    }

    if (workspace && wsNeedsAccess && await reconnect(workspace).catch(() => false)) {

      adoptWorkspace(workspace, true); return workspace;

    }

    return openFolder();

  };

  return { workspace, wsNeedsAccess, wsFiles, setWsFiles, wsReady, openFolder, switchFolder, forgetFolder, reconnectFolder, refreshFiles, ensureFolder };

}
