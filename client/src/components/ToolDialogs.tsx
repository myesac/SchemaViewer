// ----------------------------------------------------------------------------------
//  Name:    ToolDialogs.tsx
//  Author:  Mark Casey
//
//  Purpose: Dialogs for generating a schema from JSON and migrating between drafts.
//
//  Exported API:
//   • InferDialog()                → function
//   • InferFields()                → function
//   • MigrateDialog()              → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useMemo, useState } from 'react';
import { ArrowRight, CircleMinus, PenLine, AlertTriangle } from 'lucide-react';
import { Modal } from './Dialogs';
import { inferSchema, type InferOptions } from '../lib/infer';
import { findSampleLists } from '../lib/sample-lists';
import { migrate } from '../lib/migrate';
import { draftLabel, DRAFTS, type Draft } from '../lib/drafts';
import { parseJson } from '../lib/validator';

export function InferDialog({ dataText, draft, onApply, onClose }: {
  dataText: string; draft: Draft; onApply(schema: object, listId: string): void; onClose(): void;
}) {

  const [source, setSource] = useState(dataText.trim() ? 'data' : 'paste');
  const [pasted, setPasted] = useState('');
  const [listId, setListId] = useState('');      // '' = the whole document is one sample
  const [o, setO] = useState<InferOptions>({ required: 'present', formats: true, closed: false, enums: false, names: true, title: '' });
  const text = source === 'data' ? dataText : pasted;
  const parsed = useMemo(() => parseJson(text), [text]);
  const ok = text.trim() && !parsed.errors.length;
  const lists = useMemo(() => (ok ? findSampleLists(parsed.value) : []), [ok, parsed]);
  const list = lists.find((l) => l.id === listId);
  const noLists = !text.trim()
    ? 'Add your JSON first. The lists in it are then shown here.'
    : ok ? 'This JSON has no lists with items in them, so there is nothing to pick.' : 'Fix the syntax errors first. The lists are then shown here.';
  const preview = useMemo(() => {

    if (!ok) {

      return null;

    }

    return inferSchema(list?.samples ?? [parsed.value], draft, { ...o, title: o.title || undefined });

  }, [ok, parsed, o, draft, list]);

  return (
    <Modal title="Generate schema from JSON" onClose={onClose} wide>
      <div className="tool-body">
        <div className="tool-cols">
          <div className="tool-opts">
            <div className="seg">
              <button aria-pressed={source === 'data'} className={source === 'data' ? 'on' : ''} onClick={() => setSource('data')} disabled={!dataText.trim()}>Use Data pane</button>
              <button aria-pressed={source === 'paste'} className={source === 'paste' ? 'on' : ''} onClick={() => setSource('paste')}>Paste JSON</button>
            </div>
            {source === 'paste' && <textarea className="mono" rows={7} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder='{ "name": "Ada", "age": 36 }' autoFocus />}
            {text.trim() && parsed.errors.length > 0 && <div className="err-text">The JSON has a syntax error on line {text.slice(0, parsed.errors[0].offset).split('\n').length}.</div>}
            <label>List of samples
              <select value={list?.id ?? ''} onChange={(e) => setListId(e.target.value)}>
                <option value="">None: the whole document is one sample</option>
                {lists.map((l) => <option key={l.id} value={l.id}>{l.label} ({l.samples.length})</option>)}
              </select>
            </label>
            {!lists.length && <p className="hint">{noLists}</p>}
            <InferFields value={o} onChange={setO} />
          </div>
          <pre className="tool-preview">{preview ? JSON.stringify(preview, null, 2) : 'The preview appears here.'}</pre>
        </div>
        <div className="actions">
          <button onClick={onClose}>Cancel</button>
          <button className="primary" disabled={!preview} onClick={() => onApply(preview!, source === 'data' ? list?.id ?? '' : '')}>Create schema</button>
        </div>
      </div>
    </Modal>
  );

}

// How the schema is made. samples: what one sample is called.
export function InferFields({ value: o, onChange, samples = 'sample' }: { value: InferOptions; onChange(o: InferOptions): void; samples?: string }) {

  return (
    <>
      <label>Title<input value={o.title} onChange={(e) => onChange({ ...o, title: e.target.value })} placeholder="optional" /></label>
      <label>Required properties
        <select value={o.required} onChange={(e) => onChange({ ...o, required: e.target.value as InferOptions['required'] })}>
          <option value="present">Present in every {samples}</option><option value="all">All properties</option><option value="none">None</option>
        </select>
      </label>
      <Check label="Detect formats (date, email, uuid…)" v={o.formats} set={(v) => onChange({ ...o, formats: v })} />
      <Check label="Treat names that vary as keys, e.g. “ACA-Main”" v={!!o.names} set={(v) => onChange({ ...o, names: v })} />
      <Check label="Detect enums from repeated values" v={o.enums} set={(v) => onChange({ ...o, enums: v })} />
      <Check label="Disallow extra properties" v={o.closed} set={(v) => onChange({ ...o, closed: v })} />
    </>
  );

}

function Check({ label, v, set }: { label: string; v: boolean; set(v: boolean): void }) {

  return <label className="check"><input type="checkbox" checked={v} onChange={(e) => set(e.target.checked)} />{label}</label>;

}

export function MigrateDialog({ value, from, initialTo, onApply, onSwitchOnly, onClose }: {
  value: unknown; from: Draft; initialTo: Draft; onApply(schema: unknown, to: Draft): void; onSwitchOnly?(to: Draft): void; onClose(): void;
}) {

  const [to, setTo] = useState<Draft>(initialTo);
  const r = useMemo(() => migrate(value, from, to), [value, from, to]);
  const icon = { changed: <PenLine size={13} />, removed: <CircleMinus size={13} />, warning: <AlertTriangle size={13} /> };
  return (
    <Modal title="Migrate schema to another draft" onClose={onClose} wide>
      <div className="tool-body">
        <div className="migrate-head">
          <span className="badge-lg">{draftLabel(from)}</span><ArrowRight size={16} />
          <div className="seg">
            {DRAFTS.filter((d) => d.id !== from).map((d) => <button key={d.id} aria-pressed={to === d.id} className={to === d.id ? 'on' : ''} onClick={() => setTo(d.id)}>{d.label}</button>)}
          </div>
        </div>
        <div className="notes">
          {r.notes.map((n, i) => (
            <div key={i} className={`note-row ${n.kind}`}>{icon[n.kind]}<span>{n.message}</span><code>{n.path}</code></div>
          ))}
          {r.notes.length <= 1 && <div className="hint">No other changes are needed.</div>}
        </div>
        <div className="actions">
          <button onClick={onClose}>Cancel</button>
          {onSwitchOnly && <button onClick={() => onSwitchOnly(to)} title="Change the validator draft without rewriting the schema">Only switch draft</button>}
          <button className="primary" onClick={() => onApply(r.schema, to)}>Migrate to {draftLabel(to)}</button>
        </div>
      </div>
    </Modal>
  );

}
