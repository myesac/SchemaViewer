// ----------------------------------------------------------------------------------
//  Name:    Dialogs.tsx
//  Author:  Mark Casey
//
//  Purpose: Modal dialogs: new from template, save to library, and the schema library
//           with version history.
//
//  Exported API:
//   • Modal()                      → function
//   • NewDialog()                  → function
//   • SaveDialog()                 → function
//   • LibraryDialog()              → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useState, type ReactNode } from 'react';
import { FileJson, History, Trash2, X } from 'lucide-react';
import { api, type SchemaSummary, type VersionSummary } from '../lib/api';
import { TEMPLATES } from '../lib/templates';
import { draftLabel, type Draft } from '../lib/drafts';

export function Modal({ title, onClose, children, wide }: { title: string; onClose(): void; children: ReactNode; wide?: boolean }) {

  useEffect(() => {

    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);

  }, [onClose]);
  return (
    <div className="backdrop" onMouseDown={onClose}>
      <div className={`modal ${wide ? 'wide' : ''}`} onMouseDown={(e) => e.stopPropagation()}>
        <header><h2>{title}</h2><button className="icon" onClick={onClose}><X size={16} /></button></header>
        {children}
      </div>
    </div>
  );

}

export function NewDialog({ draft, onPick, onClose }: { draft: Draft; onPick(id: string): void; onClose(): void }) {

  return (
    <Modal title={`New ${draftLabel(draft)} schema`} onClose={onClose}>
      <div className="templates">
        {TEMPLATES.map((t) => (
          <button key={t.id} className="template" onClick={() => onPick(t.id)} autoFocus={t.id === 'blank'}>
            <FileJson size={20} />
            <div><strong>{t.name}</strong><span>{t.description}</span></div>
          </button>
        ))}
      </div>
    </Modal>
  );

}

export function SaveDialog({ initial, onSave, onClose }: { initial: string; onSave(name: string): void; onClose(): void }) {

  const [name, setName] = useState(initial);
  return (
    <Modal title="Save to library" onClose={onClose}>
      <form className="form" onSubmit={(e) => {

        e.preventDefault();

        if (name.trim()) {

          onSave(name.trim());

        }

      }}>
        <label>Name<input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Customer" /></label>
        <div className="actions"><button type="button" onClick={onClose}>Cancel</button><button className="primary" disabled={!name.trim()}>Save</button></div>
      </form>
    </Modal>
  );

}

const when = (s: string) => new Date(s.replace(' ', 'T') + 'Z').toLocaleString();

export function LibraryDialog({ currentId, onOpen, onRestore, onCompare, onClose, onDeleted }: {
  currentId?: number; onOpen(id: number): void; onRestore(schemaId: number, versionId: number): void; onCompare(schemaId: number, versionId: number, name: string): void; onClose(): void; onDeleted(id: number): void;
}) {

  const [items, setItems] = useState<SchemaSummary[] | null>(null);
  const [error, setError] = useState<string>();
  const [filter, setFilter] = useState('');
  const [history, setHistory] = useState<{ id: number; versions: VersionSummary[] } | null>(null);
  const load = () => api.list().then(setItems, (e) => setError(e.message));
  useEffect(() => {

    load();

  }, []);

  const del = async (s: SchemaSummary) => {

    if (!confirm(`Delete "${s.name}" and its history? This cannot be undone.`)) {

      return;

    }

    try {

      await api.remove(s.id);
      onDeleted(s.id);

    } catch (e) {

      setError((e as Error).message);

    }

    load();

  };

  const showHistory = async (id: number) => {

    if (history?.id === id) {

      return setHistory(null);

    }

    setHistory({ id, versions: await api.versions(id) });

  };

  const shown = items?.filter((s) => s.name.toLowerCase().includes(filter.toLowerCase()));

  return (
    <Modal title="Schema library" onClose={onClose} wide>
      {error && <div className="error-banner">{error}</div>}
      <input className="filter" placeholder="Filter…" value={filter} onChange={(e) => setFilter(e.target.value)} autoFocus />
      <div className="library">
        {items === null && !error && <div className="empty">Loading…</div>}
        {shown?.length === 0 && <div className="empty">{items?.length ? 'No matches.' : 'Your library is empty. Save a schema with Ctrl+S.'}</div>}
        {shown?.map((s) => (
          <div key={s.id}>
            <div className={`lib-row ${s.id === currentId ? 'current' : ''}`} onDoubleClick={() => onOpen(s.id)}>
              <FileJson size={16} />
              <div className="lib-name"><strong>{s.name}</strong><span>{draftLabel(s.draft)} · updated {when(s.updated_at)}</span></div>
              <button onClick={() => onOpen(s.id)} className="primary small">Open</button>
              <button className="icon" title="Version history" onClick={() => showHistory(s.id)} disabled={!s.versions}><History size={15} />{s.versions > 0 && <small>{s.versions}</small>}</button>
              <button className="icon danger" title="Delete" onClick={() => del(s)}><Trash2 size={15} /></button>
            </div>
            {history?.id === s.id && (
              <div className="versions">
                {history.versions.map((v, i) => (
                  <div key={v.id} className="version">
                    <span>Version {history.versions.length - i} · {when(v.created_at)} · {draftLabel(v.draft)}</span>
                    <span className="ver-actions">
                      <button className="small" onClick={() => onCompare(s.id, v.id, s.name)}>Compare</button>
                      <button className="small" onClick={() => onRestore(s.id, v.id)}>Restore</button>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </Modal>
  );

}

//
// Asks for the server access token.
// @param rejected - true when a previously entered token was refused
//
export function TokenDialog({ rejected, onSubmit, onCancel }: { rejected: boolean; onSubmit(token: string): void; onCancel(): void }) {

  const [token, setToken] = useState('');

  return (
    <Modal title="Access token required" onClose={onCancel}>
      <form className="form" onSubmit={(e) => {

        e.preventDefault();

        if (token.trim()) {

          onSubmit(token.trim());

        }

      }}>
        {rejected && <div className="error-banner flush">That token was not accepted.</div>}
        <p className="hint">This server is protected. Ask its owner for the access token: it is in <code>server/data/access-token.txt</code> on the server, or in a shared link.</p>
        <label>Access token<input autoFocus type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} /></label>
        <div className="actions"><button type="button" onClick={onCancel}>Cancel</button><button className="primary" disabled={!token.trim()}>Continue</button></div>
      </form>
    </Modal>
  );

}
