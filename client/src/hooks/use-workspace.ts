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
import { openWorkspace, reconnect, restoreWorkspace, type Workspace, type WorkspaceFile } from '../lib/workspace';

//
// @param notify   - shows a message to the user
// @param onOpened - called after the user opens a folder
//
export function useWorkspace(notify: (text: string, kind?: 'ok' | 'err') => void, onOpened: () => void) {

  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [wsNeedsAccess, setWsNeedsAccess] = useState(false);
  const [wsFiles, setWsFiles] = useState<WorkspaceFile[]>([]);
  const wsReady = workspace !== null && !wsNeedsAccess;

  const adoptWorkspace = (ws: Workspace, granted: boolean) => {

    setWorkspace(ws); setWsNeedsAccess(!granted); setWsFiles(granted ? [...ws.files] : []);

  };

  useEffect(() => {

    restoreWorkspace().then((r) => r && adoptWorkspace(r.workspace, r.granted));

  }, []);

  const openFolder = async (): Promise<Workspace | null> => {

    try {

      const ws = await openWorkspace();

      if (ws) {

        adoptWorkspace(ws, true); onOpened();
        notify(`Opened “${ws.name}” · ${ws.files.length} JSON file${ws.files.length === 1 ? '' : 's'}`);

      }

      return ws;

    } catch (e) {

      notify((e as Error).message, 'err'); return null;

    }

  };

  const reconnectFolder = async () => {

    if (workspace && await reconnect(workspace).catch(() => false)) {

      adoptWorkspace(workspace, true);

    }

  };

  const refreshFiles = async () => {

    if (workspace && wsReady) {

      setWsFiles([...await workspace.scan()]);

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

  return { workspace, wsNeedsAccess, wsFiles, setWsFiles, wsReady, openFolder, reconnectFolder, refreshFiles, ensureFolder };

}
