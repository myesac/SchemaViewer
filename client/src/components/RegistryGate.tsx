// ----------------------------------------------------------------------------------
//  Name:    RegistryGate.tsx
//  Author:  Mark Casey
//
//  Purpose: Shows its content when the registry is loaded; until then helps the user
//           choose, reconnect or correct the registry folder.
//
//  Exported API:
//   • RegistryGate()               → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { ReactNode } from 'react';
import { FolderOpen } from 'lucide-react';
import type { RegistryState } from '../hooks/use-registry';
import type { CatalogFile } from '../lib/registry';
import type { Workspace } from '../lib/workspace';

// ── Component ──────────────────────────────────────────────
//
// @param suggest  - the open folder, if it has a registry in it
// @param children - rendered with the loaded catalog
//
export function RegistryGate({ reg, suggest, children }: { reg: RegistryState; suggest: Workspace | null; children(file: CatalogFile): ReactNode }) {

  if (reg.file) {

    return children(reg.file);

  }

  if (reg.ws && reg.needsAccess) {

    return (
      <div className="gate">
        <p>Allow access to “{reg.ws.name}” again to read the registry. If offered, choose <strong>Allow on every visit</strong> to stop being asked.</p>
        <div className="btn-row">
          <button className="primary" autoFocus onClick={reg.reconnect}><FolderOpen size={14} /> Reconnect “{reg.ws.name}”</button>
          <button onClick={reg.choose}>Choose another folder…</button>
        </div>
      </div>
    );

  }

  if (reg.ws && reg.file === undefined) {

    return <div className="gate"><p className="hint">Reading the registry…</p></div>;

  }

  return (
    <div className="gate">
      {reg.error && <div className="err-text">{reg.error}</div>}
      {reg.ws && !reg.error && <p>There is no <code>{reg.name ? `${reg.name}/` : ''}catalog.json</code> in “{reg.ws.name}”.</p>}
      <p>Choose the root folder: the one that contains {reg.name ? <>the <code>{reg.name}</code> folder</> : 'the catalog'}, usually <code>adf-schemas</code>. It is remembered separately from your data folder. To use a registry folder with another name, open the settings (the cog at the top).</p>
      <div className="btn-row">
        {suggest && <button className="primary" autoFocus onClick={() => reg.use(suggest)}><FolderOpen size={14} /> Use “{suggest.name}”</button>}
        <button className={suggest ? '' : 'primary'} onClick={reg.choose}><FolderOpen size={14} /> Choose folder…</button>
      </div>
    </div>
  );

}
