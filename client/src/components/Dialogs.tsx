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
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useFocusTrap } from '../lib/focus';
import { FileJson, X } from 'lucide-react';
import { TEMPLATES } from '../lib/templates';
import { draftLabel, type Draft } from '../lib/drafts';

export function Modal({ title, onClose, children, wide }: { title: string; onClose(): void; children: ReactNode; wide?: boolean }) {

  useEffect(() => {

    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);

  }, [onClose]);
  const box = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useFocusTrap(box);
  return (
    <div className="backdrop" onMouseDown={onClose}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} className={`modal ${wide ? 'wide' : ''}`} onMouseDown={(e) => e.stopPropagation()}>
        <header><h2 id={titleId}>{title}</h2><button className="icon" onClick={onClose} aria-label="Close"><X size={16} /></button></header>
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

//
// Asks for the file name (a path inside the open folder) to save to.
// @param kind - 'schema' adds .schema.json, 'data' adds .json, when no extension is given
// @param taken - paths already in the folder (warns before overwriting)
//
export function SaveDialog({ kind, folder, initial, taken, onSave, onClose }: {
  kind: 'schema' | 'data'; folder: string; initial: string; taken: string[]; onSave(path: string): void; onClose(): void;
}) {

  const [name, setName] = useState(initial);
  const path = withExtension(name.trim().replace(/\\/g, '/').replace(/^\/+/, ''), kind);
  const bad = !path || path.split('/').some((p) => p === '..' || p === '.' || !p);
  const exists = !bad && taken.includes(path);

  return (
    <Modal title={kind === 'schema' ? 'Save schema' : 'Save data'} onClose={onClose}>
      <form className="form" onSubmit={(e) => {

        e.preventDefault();

        if (!bad) {

          onSave(path);

        }

      }}>
        <label>File name in “{folder}”<input autoFocus value={name} onChange={(e) => setName(e.target.value)}
          placeholder={kind === 'schema' ? 'e.g. customer.schema.json' : 'e.g. customer.json'} /></label>
        {!bad && <p className="hint">Saves to <code>{folder}/{path}</code>{exists && <strong> · replaces the existing file</strong>}</p>}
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
          <button type="button" onClick={() => ask.resolve('cancel')}>Cancel</button>
          <button type="button" className={ask.danger && !ask.canSave ? 'danger' : ''} autoFocus={!ask.canSave} onClick={() => ask.resolve('confirm')}>{ask.confirmLabel}</button>
          {ask.canSave && <button type="button" className="primary" autoFocus onClick={() => ask.resolve('save')}>Save</button>}
        </div>
      </div>
    </Modal>
  );

}
