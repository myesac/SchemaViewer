// ----------------------------------------------------------------------------------
//  Name:    FilesPanel.tsx
//  Author:  Mark Casey
//
//  Purpose: Sidebar list of the open folder's schema and data files. Opens a folder,
//           reconnects a remembered one, and opens files into the schema or data pane.
//
//  Exported API:
//   • FilesPanel()                 → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useState } from 'react';
import { Braces, FileJson, FolderOpen, RefreshCw, Search } from 'lucide-react';
import { MAX_FILES, type Workspace, type WorkspaceFile } from '../lib/workspace';

// ── Types ──────────────────────────────────────────────────
interface Props {
  workspace:   Workspace | null;
  needsAccess: boolean;            // a remembered folder is waiting for the user to allow access
  supported:   boolean;
  files:       WorkspaceFile[];
  schemaPath?: string;
  dataPath?:   string;
  onOpenFolder(): void;
  onReconnect(): void;
  onRefresh(): void;
  onOpenFile(file: WorkspaceFile, as: 'schema' | 'data'): void;
}

// ── Component ──────────────────────────────────────────────
export function FilesPanel(p: Props) {

  const [filter, setFilter] = useState('');

  if (!p.supported) {

    return (
      <div className="files-panel">
        <div className="empty">
          This browser cannot open local folders. Use Chrome or Edge to work with files on your disk.
          Until then, Open and Download work with single files.
        </div>
      </div>
    );

  }

  if (!p.workspace) {

    return (
      <div className="files-panel">
        <div className="empty">
          <p>Open a folder on your computer to save schemas and data files there.</p>
          <button className="primary" onClick={p.onOpenFolder}><FolderOpen size={14} /> Open folder…</button>
        </div>
      </div>
    );

  }

  if (p.needsAccess) {

    return (
      <div className="files-panel">
        <div className="empty">
          <p>Allow access to “{p.workspace.name}” again to see its files. If offered, choose “Allow on every visit” to stop being asked.</p>
          <button className="primary" onClick={p.onReconnect}><FolderOpen size={14} /> Reconnect “{p.workspace.name}”</button>
          <button onClick={p.onOpenFolder}>Open another folder…</button>
        </div>
      </div>
    );

  }

  const q = filter.trim().toLowerCase();
  const shown = q ? p.files.filter((f) => f.path.toLowerCase().includes(q)) : p.files;
  const schemas = shown.filter((f) => f.kind === 'schema');
  const data = shown.filter((f) => f.kind === 'data');

  const row = (f: WorkspaceFile) => {

    const active = f.path === p.schemaPath || f.path === p.dataPath;
    const cut = f.path.lastIndexOf('/');
    const other = f.kind === 'schema' ? 'data' : 'schema';
    return (
      <li key={f.path}>
        <button className={`file-row ${active ? 'sel' : ''}`} title={`${f.path}${f.id ? `\n$id: ${f.id}` : ''}`}
          onClick={() => p.onOpenFile(f, f.kind)}>
          {f.kind === 'schema' ? <Braces size={14} /> : <FileJson size={14} />}
          <span className="file-text">
            <span className="file-name">{f.path.slice(cut + 1)}</span>
            {cut > 0 && <span className="file-dir">{f.path.slice(0, cut)}</span>}
          </span>
        </button>
        <button className="file-alt small" title={`Open as ${other}`} onClick={() => p.onOpenFile(f, other)}>as {other}</button>
      </li>
    );

  };

  return (
    <div className="files-panel">
      <div className="files-head">
        <FolderOpen size={14} />
        <strong title={p.workspace.name}>{p.workspace.name}</strong>
        <div className="spacer" />
        <button className="icon" title="Refresh file list" aria-label="Refresh file list" onClick={p.onRefresh}><RefreshCw size={14} /></button>
        <button className="icon" title="Open another folder" aria-label="Open another folder" onClick={p.onOpenFolder}><FolderOpen size={14} /></button>
      </div>
      <label className="files-filter"><Search size={13} /><input placeholder="Filter files" value={filter} onChange={(e) => setFilter(e.target.value)} /></label>
      {p.workspace.truncated && <p className="hint files-note">Only the first {MAX_FILES.toLocaleString()} JSON files are listed. Open a sub-folder to see the others.</p>}
      <div className="files-list">
        <h3>Schemas <span>{schemas.length}</span></h3>
        {schemas.length ? <ul>{schemas.map(row)}</ul> : <div className="files-none">No schema files{q ? ' match' : ''}</div>}
        <h3>Data <span>{data.length}</span></h3>
        {data.length ? <ul>{data.map(row)}</ul> : <div className="files-none">No data files{q ? ' match' : ''}</div>}
      </div>
    </div>
  );

}
