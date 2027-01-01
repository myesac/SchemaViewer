// ----------------------------------------------------------------------------------
//  Name:    AddSchemaDialog.tsx
//  Author:  Mark Casey
//
//  Purpose: Adds the schema in the Schema panel to the registry: as a draft, which has a title, an owner
//           and subscribers but no version yet, or on to Promote to release it.
//
//  Exported API:
//   • AddSchemaDialog()            → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useState } from 'react';
import { CircleCheck, CircleX, PencilLine, Rocket } from 'lucide-react';
import { CommitBox } from './CommitBox';
import { Modal } from './Dialogs';
import { RegistryGate } from './RegistryGate';
import { SubscribersTable } from './SubscribersTable';
import type { RegistryState } from '../hooks/use-registry';
import { addDraft, checkCatalog, schemaLike, slug, type CatalogFile } from '../lib/registry';
import type { Workspace } from '../lib/workspace';

// ── Types ──────────────────────────────────────────────────
interface Props {
  reg:         RegistryState;
  suggest:     Workspace | null;
  name:        string;                 // of the document: its file name, or "Untitled"
  schemaValue: unknown;
  onAdded(): void;
  onPromote(): void;
  onOpenRegistry(): void;
  onClose(): void;
}

// ── Dialog ─────────────────────────────────────────────────
export function AddSchemaDialog(p: Props) {

  return (
    <Modal title="Add this schema to the Registry" wide onClose={p.onClose}>
      <RegistryGate reg={p.reg} suggest={p.suggest}>{(file) => <Form {...p} file={file} />}</RegistryGate>
    </Modal>
  );

}

function Form({ reg, file, name, schemaValue, onAdded, onPromote, onOpenRegistry, onClose }: Props & { file: CatalogFile }) {

  const info = (schemaValue && typeof schemaValue === 'object' ? schemaValue : {}) as { title?: unknown; description?: unknown };
  const [known] = useState(() => file.catalog.schemas[schemaLike(file.catalog, name, info.title)]);
  const [draft, setDraft] = useState(true);
  const [title, setTitle] = useState(typeof info.title === 'string' && info.title ? info.title : name === 'Untitled' ? '' : name);
  const [id, setId] = useState(slug(title));
  const [description, setDescription] = useState(typeof info.description === 'string' ? info.description : '');
  const [owner, setOwner] = useState('');
  const [subscribers, setSubscribers] = useState<{ name: string; email: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<string[] | null>(null);
  const next = addDraft(file.catalog, { id, title, description, owner, subscribers });
  const errors = checkCatalog(next, reg.missing).filter((i) => i.schema === next.schemas.length - 1 && i.severity === 'error').map((i) => i.message);

  const save = async () => {

    setBusy(true); setError('');

    try {

      await reg.save(next);
      setDone([file.path]); onAdded();

    } catch (e) {

      setError((e as Error).message);

    }

    setBusy(false);

  };

  if (done && reg.ws) {

    return (
      <div className="tool-body">
        <p className="done-line"><CircleCheck size={16} /> {title} is in the Registry as a draft.</p>
        <p className="hint">The schema itself was not copied. Keep working on your own file, and choose <strong>Promote</strong> in the Schema panel when it is ready to be released.</p>
        <CommitBox ws={reg.ws} paths={done} suggested={`Add ${id} to the registry as a draft`} />
        <div className="actions"><button onClick={onOpenRegistry}>Open the Registry</button><button onClick={onClose}>Done</button></div>
      </div>
    );

  }

  if (known) {

    return (
      <div className="tool-body">
        <p>“{known.title || known.id}” is in the Registry already{known.versions.length ? '' : ', as a draft'}. Release this schema as its {known.versions.length ? 'next' : 'first'} version when it is ready.</p>
        <div className="actions"><button onClick={onOpenRegistry}>Open the Registry</button><button className="primary" onClick={onPromote}><Rocket size={14} /> Release it…</button></div>
      </div>
    );

  }

  return (
    <form className="tool-body promote" onSubmit={(e) => {

      e.preventDefault(); draft ? save() : onPromote();

    }}>
      <div className="add-choice" role="radiogroup" aria-label="How to add it">
        {([[true, PencilLine, 'As a draft', 'It is listed with its owner and subscribers, so others know it is coming. It has no version yet, and nobody is told.'],
          [false, Rocket, 'Release it now', 'Version 1.0.0 is copied to the Registry, and can be used. Data can be checked with it.']] as const).map(([value, Icon, label, text]) => (
          <button key={label} type="button" role="radio" aria-checked={draft === value} className={draft === value ? 'on' : ''} onClick={() => setDraft(value)}><Icon size={18} /><strong>{label}</strong><span>{text}</span></button>
        ))}
      </div>
      {draft && (
        <>
          <div className="reg-fields">
            <label>Title<input value={title} required placeholder="e.g. Airline Prospects" onChange={(e) => {

              setTitle(e.target.value);

              if (!id || id === slug(title)) {

                setId(slug(e.target.value));

              }

            }} /></label>
            <label>ID<input value={id} required placeholder="e.g. airline-prospects" onChange={(e) => setId(e.target.value)} onBlur={() => setId(slug(id))} /></label>
            <label className="full">Description<textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
            <label>Owner<input value={owner} placeholder="e.g. solutions" onChange={(e) => setOwner(e.target.value)} /></label>
          </div>
          <details><summary>Subscribers ({subscribers.length})</summary><SubscribersTable value={subscribers} onChange={setSubscribers} others={file.catalog.schemas} /></details>
          {title && id && errors.map((m) => <div key={m} className="reg-issue error"><CircleX size={14} /> {m}</div>)}
        </>
      )}
      <p className="hint">{draft ? <>Adds an entry to <code>{reg.ws?.name}/{file.path}</code>. Your schema file is not changed or copied.</> : 'The next window asks for the title, the version and the subscribers.'}</p>
      {error && <div className="err-text" role="alert">{error}</div>}
      <div className="actions">
        <button type="button" onClick={onClose}>Cancel</button>
        <button className="primary" disabled={busy || (draft && errors.length > 0)}>{draft ? busy ? 'Adding…' : 'Add as a draft' : 'Next: release it…'}</button>
      </div>
    </form>
  );

}
