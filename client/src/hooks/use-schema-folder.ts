// ----------------------------------------------------------------------------------
//  Name:    use-schema-folder.ts
//  Author:  Mark Casey
//
//  Purpose: The folder that the schemas to check with are listed from: the one the user chose, else
//           the usual one in the open folder or in the registry folder, else the open folder.
//
//  Exported API:
//   • SchemaFolder                 → type
//   • useSchemaFolder()            → SchemaFolder
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useMemo, useState } from 'react';
import { findDefaultFolder, folderLabel, type FolderPart } from '../lib/schema-folder';
import { Workspace, type WorkspaceFile } from '../lib/workspace';
import type { Messages } from './use-messages';
import type { RegistryState } from './use-registry';
import { useWorkspace } from './use-workspace';

// ── Types ──────────────────────────────────────────────────
export type SchemaFolder = ReturnType<typeof useSchemaFolder>;

interface Shown {
  ws:     Workspace;
  label:  string;
  inside: string | null;               // its path in the open folder; null when it is somewhere else
}

// ── Constants ──────────────────────────────────────────────
const nothing = () => undefined;

// ── Hook ───────────────────────────────────────────────────
export function useSchemaFolder(folder: ReturnType<typeof useWorkspace>, registry: RegistryState, { notify, attempt }: Messages) {

  const chosen = useWorkspace(notify, nothing, 'schemas');
  const { workspace, wsReady, wsFiles } = folder;
  const { ws: registryWs, ready: registryReady, file } = registry;
  const { workspace: mine, wsReady: mineReady } = chosen;
  const registryRoot = file?.root ?? '';
  const [shown, setShown] = useState<Shown | null>(null);
  const [refreshed, setRefreshed] = useState(0);

  useEffect(() => {

    let gone = false;

    const find = async () => {

      const open = workspace && wsReady ? workspace : null;
      const places: FolderPart[] = [...(open ? [{ ws: open, root: '' }] : []), ...(registryWs && registryReady ? [{ ws: registryWs, root: registryRoot }] : [])];
      const ws = mine ? mineReady ? mine : null : await findDefaultFolder(places) ?? open;

      if (!ws) {

        return null;

      }

      const inside = await open?.root.resolve(ws.root);

      // The open folder is listed already.
      if (!inside) {

        await ws.scan();

      }

      return { ws, label: await folderLabel(ws, places), inside: inside ? inside.join('/') : null };

    };

    find().then((s) => gone || setShown(s), (e: Error) => {

      if (!gone) {

        setShown(null); notify(`The folder with the schemas could not be read: ${e.message}`, 'err');

      }

    });

    return () => {

      gone = true;

    };

  }, [workspace, wsReady, registryWs, registryReady, registryRoot, mine, mineReady, refreshed, notify]);

  const files = useMemo((): WorkspaceFile[] => {

    const all = !shown ? [] : shown.inside === null ? shown.ws.files : wsFiles.filter((f) => !shown.inside || f.path.startsWith(`${shown.inside}/`));
    return all.filter((f) => f.kind === 'schema');

  }, [shown, wsFiles]);

  // The data folder's own schemas, when another folder is shown.
  const canUseData = !!workspace && wsReady && shown?.inside !== '' && wsFiles.some((f) => f.kind === 'schema');
  const waiting = mine && !mineReady ? { name: mine.name, reconnect: chosen.reconnectFolder }
    : !mine && registryWs && registry.needsAccess ? { name: registryWs.name, reconnect: registry.reconnect } : null;

  return {
    label: shown?.label ?? '',
    files,
    // Where the files are, when that is not the open folder.
    from: useMemo(() => (shown && shown.inside === null ? { ws: shown.ws, label: shown.label } : undefined), [shown]),
    waiting,                           // a folder the browser needs the user's OK for
    choose:  chosen.openFolder,
    // Back to the usual folder, when the user chose one.
    forget:  mine ? () => attempt(chosen.forgetFolder) : undefined,
    useData: canUseData ? () => attempt(() => chosen.switchFolder(new Workspace(workspace.root))) : undefined,
    refresh: () => setRefreshed((n) => n + 1),
  };

}
