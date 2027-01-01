// ----------------------------------------------------------------------------------
//  Name:    Dialogs.tsx
//  Author:  Mark Casey
//
//  Purpose: Modal dialogs: the frame they share, new from template, save to a folder, and
//           asking a question.
//
//  Exported API:
//   • Modal()                      → function
//   • NewDialog()                  → function
//   • SaveDialog()                 → function
//   • Ask                          → interface
//   • ConfirmDialog()              → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useId, useRef, useState, type ReactNode } from 'react';
import { useEscape, useFocusTrap } from '../lib/focus';
import { FileJson, FolderOpen, X } from 'lucide-react';
import { TEMPLATES } from '../lib/templates';
import { draftLabel, type Draft } from '../lib/drafts';
import { pickSaveFolder, type Workspace } from '../lib/workspace';

// @param full - as large as the window allows, for a text
export function Modal({ title, onClose, children, wide, full }: { title: string; onClose(): void; children: ReactNode; wide?: boolean; full?: boolean }) {

  useEscape(onClose);
  const box = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useFocusTrap(box);
  return (
    <div className="backdrop" onMouseDown={onClose}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className={`modal ${full ? 'full' : wide ? 'wide' : ''}`} onMouseDown={(e) => e.stopPropagation()}>
        <header><h2 id={titleId}>{title}</h2><button className="icon" onClick={onClose} aria-label="Close"><X size={16} /></button></header>
        {children}
      </div>
    </div>
  );

}

export function NewDialog({ draft, onPick, onClose }: { draft: Draft; onPick(id: string): void; onClose(): void }) {

  return (
    <Modal title={`Create ${draftLabel(draft)} schema from a template`} onClose={onClose}>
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

//
// Asks for the folder and file name to save to. The folder is one inside the open folder, or
// another one on the computer, which then becomes the open folder.
// @param kind    - 'schema' adds .schema.json, 'data' adds .json, when no extension is given
// @param initial - the current path or a suggested name
//
export function SaveDialog({ kind, workspace, initial, onSave, onClose }: {
  kind: 'schema' | 'data'; workspace: Workspace; initial: string; onSave(path: string, ws: Workspace): void; onClose(): void;
}) {

  const cut = initial.lastIndexOf('/');
  const [target, setTarget] = useState(workspace);
  const [folder, setFolder] = useState(cut < 0 ? '' : initial.slice(0, cut));
  const [name, setName] = useState(initial.slice(cut + 1));
  const [error, setError] = useState('');
  const file = withExtension(name.trim().replace(/\\/g, '/').replace(/^\/+/, ''), kind);
  const path = folder ? `${folder}/${file}` : file;
  const bad = !file || file.split('/').some((p) => p === '..' || p === '.' || !p);
  // Windows and macOS ignore case in file names.
  const exists = !bad && target.files.some((f) => f.path.toLowerCase() === path.toLowerCase());
  const folders = !folder || target.folders.includes(folder) ? target.folders : [...target.folders, folder].sort((a, b) => a.localeCompare(b));

  const browse = async () => {

    setError('');

    try {

      const picked = await pickSaveFolder([...new Set([target, workspace])]);

      if (picked) {

        setTarget(picked.workspace); setFolder(picked.folder);

      }

    } catch (e) {

      setError((e as Error).message);

    }

  };

  return (
    <Modal title={kind === 'schema' ? 'Save schema' : 'Save data'} onClose={onClose}>
      <form className="form" onSubmit={(e) => {

        e.preventDefault();

        if (!bad) {

          onSave(path, target);

        }

      }}>
        <label>File name<input autoFocus value={name} onChange={(e) => setName(e.target.value)}
          placeholder={kind === 'schema' ? 'e.g. customer.schema.json' : 'e.g. customer.json'} /></label>
        <div className="save-folder">
          <label>Folder
            <select value={folder} onChange={(e) => setFolder(e.target.value)}>
              <option value="">{target.name}</option>
              {folders.map((f) => <option key={f} value={f}>{target.name}/{f}</option>)}
            </select>
          </label>
          <button type="button" onClick={browse}><FolderOpen size={14} /> Browse…</button>
        </div>
        {error && <div className="err-text">{error}</div>}
        {target !== workspace && <p className="hint">This is outside “{workspace.name}”. Saving here makes “{target.name}” the open folder.</p>}
        {!bad && <p className="hint">Saves to <code>{target.name}/{path}</code>{exists && <strong> · replaces the existing file</strong>}</p>}
        <div className="actions"><button type="button" onClick={onClose}>Cancel</button><button className="primary" disabled={bad}>{exists ? 'Replace' : 'Save'}</button></div>
      </form>
    </Modal>
  );

}

function withExtension(name: string, kind: 'schema' | 'data'): string {

  if (!name || /\.json$/i.test(name)) {

    return name;

  }

  return name + (kind === 'schema' ? '.schema.json' : '.json');

}

//
// A question with up to three answers: an optional Save, the confirming action, and Cancel.
//
export interface Ask {
  title:        string;
  message:      string;
  confirmLabel: string;
  danger?:      boolean;
  canSave?:     boolean;
  resolve(answer: 'save' | 'confirm' | 'cancel'): void;
}

export function ConfirmDialog({ ask }: { ask: Ask }) {

  return (
    <Modal title={ask.title} onClose={() => ask.resolve('cancel')}>
      <div className="form">
        <p>{ask.message}</p>
        <div className="actions">
          <button type="button" autoFocus={!!ask.danger && !ask.canSave} onClick={() => ask.resolve('cancel')}>Cancel</button>
          <button type="button" className={ask.danger ? 'danger' : ''} autoFocus={!ask.canSave && !ask.danger} onClick={() => ask.resolve('confirm')}>{ask.confirmLabel}</button>
          {ask.canSave && <button type="button" className="primary" autoFocus onClick={() => ask.resolve('save')}>Save</button>}
        </div>
      </div>
    </Modal>
  );

}
