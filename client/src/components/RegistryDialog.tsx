// ----------------------------------------------------------------------------------
//  Name:    RegistryDialog.tsx
//  Author:  Mark Casey
//
//  Purpose: The ADF registry editor: the schemas in catalog.json with their details,
//           versions and subscribers. Changes are checked while editing, shown as a
//           comparison before saving, and can then be committed and pushed.
//
//  Exported API:
//   • RegistryDialog()             → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, CircleCheck, CircleX, FolderOpen, Plus, Trash2, WandSparkles } from 'lucide-react';
import { CommitBox } from './CommitBox';
import { Modal } from './Dialogs';
import { DiffDialog } from './DiffDialog';
import { RegistryGate } from './RegistryGate';
import { SubscribersTable } from './SubscribersTable';
import type { RegistryState } from '../hooks/use-registry';
import {
  checkCatalog, highestVersion, nextVersion, otherVersion, serializeCatalog, today, versionDefaults,
  type Catalog, type CatalogFile, type CatalogSchema, type CatalogTab, type CatalogVersion,
} from '../lib/registry';
import type { Workspace } from '../lib/workspace';

// ── Types ──────────────────────────────────────────────────
interface Props {
  reg:     RegistryState;
  suggest: Workspace | null;       // the open folder, if it has a registry in it
  theme:   'dark' | 'light';
  confirm(title: string, message: string, label: string): Promise<boolean>;
  onOpenVersion(schema: CatalogSchema, version: CatalogVersion): void;
  onClose(): void;
}

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

// ── Dialog ─────────────────────────────────────────────────
export function RegistryDialog(p: Props) {

  const [dirty, setDirty] = useState(false);

  // True when it is fine to lose the edits: there are none, or the user says so.
  const mayLeave = async () => !dirty || p.confirm('Unsaved changes', 'Your changes to the registry have not been saved.', 'Discard changes');

  const close = async () => {

    if (await mayLeave()) {

      p.onClose();

    }

  };

  return (
    <Modal title="ADF Registry" size="large" onClose={close}>
      <RegistryGate reg={p.reg} suggest={p.suggest}>
        {(file) => <Editor {...p} file={file} onDirty={setDirty} mayLeave={mayLeave} />}
      </RegistryGate>
    </Modal>
  );

}

// ── Editor ─────────────────────────────────────────────────
function Editor({ reg, file, theme, confirm, onOpenVersion, onDirty, mayLeave }: Props & { file: CatalogFile; onDirty(d: boolean): void; mayLeave(): Promise<boolean> }) {

  const [draft, setDraft] = useState<Catalog>(file.catalog);
  const [sel, setSel] = useState(0);
  const [tab, setTab] = useState<CatalogTab>('versions');
  const [review, setReview] = useState(false);
  const [saved, setSaved] = useState<{ paths: string[]; message: string } | null>(null);
  const [error, setError] = useState('');
  const dirty = draft !== file.catalog;
  const issues = useMemo(() => checkCatalog(draft, reg.missing), [draft, reg.missing]);
  const errors = issues.filter((i) => i.severity === 'error');
  const schema = draft.schemas[sel] as CatalogSchema | undefined;

  useEffect(() => {

    setDraft(file.catalog);

  }, [file]);
  useEffect(() => {

    onDirty(dirty);

  }, [dirty]);

  const change = (next: Catalog) => {

    setDraft(next); setSaved(null);

  };

  const update = (patch: Partial<CatalogSchema>) => change({ ...draft, schemas: draft.schemas.map((s, i) => (i === sel ? { ...s, ...patch } : s)) });

  const addSchema = () => {

    change({ ...draft, schemas: [...draft.schemas, { id: '', title: '', description: '', owner: '', status: 'draft', deprecated: false, source_path: '', documentation_url: '', subscribers: [], versions: [] }] });
    setSel(draft.schemas.length); setTab('details');

  };

  const removeSchema = async () => {

    if (schema && await confirm('Remove schema?', `Remove “${schema.title || schema.id || 'this schema'}”, its ${count(schema.versions.length, 'version')} and ${count(schema.subscribers.length, 'subscriber')} from the catalog? The schema files stay on disk.`, 'Remove')) {

      change({ ...draft, schemas: draft.schemas.filter((_, i) => i !== sel) }); setSel(Math.max(0, sel - 1));

    }

  };

  const stamped = { ...draft, generated: `${today()}T00:00:00Z` };

  const save = async () => {

    try {

      await reg.save(stamped);
      setSaved({ paths: [file.path], message: 'Update the ADF schemas catalog' }); setError('');

    } catch (e) {

      setError((e as Error).message);

    }

    setReview(false);

  };

  const mark = (i: number, t?: CatalogTab) => {

    const mine = issues.filter((x) => x.schema === i && (!t || x.tab === t));
    return mine.some((x) => x.severity === 'error') ? <CircleX size={13} className="bad" aria-label="Has errors" /> : mine.length ? <AlertTriangle size={13} className="warn" aria-label="Has warnings" /> : null;

  };

  return (
    <div className="registry">
      <nav className="reg-list" aria-label="Schemas">
        {draft.schemas.map((s, i) => (
          <button key={i} className={i === sel ? 'sel' : ''} aria-current={i === sel} onClick={() => setSel(i)}>
            <strong>{s.title || s.id || 'New schema'}</strong>{mark(i)}
            <span>{s.latest_version ?? 'no version'} · {count(s.subscribers.length, 'subscriber')}</span>
          </button>
        ))}
        <button className="reg-add" onClick={addSchema}><Plus size={14} /> New schema</button>
        <div className="spacer" />
        <button className="ghost" title={`Reading ${reg.ws?.name}/${file.path}`} onClick={async () => {

          if (await mayLeave()) {

            reg.choose();

          }

        }}><FolderOpen size={13} /> {reg.ws?.name}: change…</button>
      </nav>

      <section className="reg-main">
        {!schema && <div className="empty">The registry has no schemas yet. Add one, or promote a schema from the Schema panel.</div>}
        {schema && (
          <>
            <div className="reg-head">
              <h3>{schema.title || 'New schema'}</h3>
              {schema.status && <span className="badge yes">{schema.status}</span>}
              {schema.deprecated && <span className="badge old">deprecated</span>}
              <div className="spacer" />
              <button className="ghost" onClick={removeSchema}><Trash2 size={13} /> Remove</button>
            </div>
            <div className="problems-tabs" role="tablist">
              {([['versions', `Versions (${schema.versions.length})`], ['subscribers', `Subscribers (${schema.subscribers.length})`], ['details', 'Details']] as const).map(([t, label]) => (
                <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>{label} {mark(sel, t)}</button>
              ))}
            </div>
            <div className="reg-body">
              {issues.filter((i) => i.schema === sel && i.tab === tab).map((i, n) => (
                <div key={n} className={`reg-issue ${i.severity}`}>{i.severity === 'error' ? <CircleX size={14} /> : <AlertTriangle size={14} />} {i.message}</div>
              ))}
              {tab === 'versions' && <Versions key={sel} catalog={draft} schema={schema} missing={reg.missing} onChange={update} onOpen={async (v) => {

                if (await mayLeave()) {

                  onOpenVersion(schema, v);

                }

              }} />}
              {tab === 'subscribers' && <SubscribersTable value={schema.subscribers} onChange={(subscribers) => update({ subscribers })} others={draft.schemas.filter((_, i) => i !== sel)} />}
              {tab === 'details' && <Details schema={schema} onChange={update} />}
            </div>
          </>
        )}
      </section>

      <footer className="reg-foot">
        {error && <div className="err-text">{error}</div>}
        {saved && !dirty && reg.ws && (
          <>
            <p className="done-line"><CircleCheck size={15} /> Saved {reg.ws.name}/{file.path}</p>
            <CommitBox ws={reg.ws} paths={saved.paths} suggested={saved.message} />
          </>
        )}
        {(dirty || !saved) && (
          <div className="actions">
            <span className="hint">{!dirty ? 'No unsaved changes' : errors.length ? `Fix ${count(errors.length, 'problem')} before saving` : 'Unsaved changes'}</span>
            <div className="spacer" />
            <button disabled={!dirty} onClick={() => setDraft(file.catalog)}>Undo all</button>
            <button className="primary" disabled={!dirty || errors.length > 0} onClick={() => setReview(true)}>Review &amp; save…</button>
          </div>
        )}
      </footer>

      {review && <DiffDialog title="Review changes to catalog.json" theme={theme} left={{ label: 'On disk', text: file.text }} right={{ label: 'Your changes', text: serializeCatalog(stamped, file.text) }}
        action={{ label: 'Save catalog.json', run: save }} onClose={() => setReview(false)} />}
    </div>
  );

}

// ── Details ────────────────────────────────────────────────
function Details({ schema, onChange }: { schema: CatalogSchema; onChange(patch: Partial<CatalogSchema>): void }) {

  const field = (key: 'title' | 'id' | 'owner' | 'source_path' | 'documentation_url' | 'status', label: string, placeholder = '') => (
    <label>{label}<input value={schema[key] ?? ''} placeholder={placeholder} list={key === 'status' ? 'reg-status' : undefined} onChange={(e) => onChange({ [key]: e.target.value })} /></label>
  );

  return (
    <div className="reg-fields">
      {field('title', 'Title', 'e.g. Venue Definition Schema')}
      {field('id', 'ID', 'e.g. venue-definition')}
      <label className="full">Description<textarea rows={3} value={schema.description ?? ''} onChange={(e) => onChange({ description: e.target.value })} /></label>
      {field('owner', 'Owner', 'e.g. solutions')}
      {field('status', 'Status')}
      <datalist id="reg-status"><option value="draft" /><option value="stable" /><option value="deprecated" /></datalist>
      {field('source_path', 'Folder', 'e.g. venue-definition-schemas')}
      {field('documentation_url', 'Documentation link', 'https://…')}
      <label className="check full"><input type="checkbox" checked={!!schema.deprecated} onChange={(e) => onChange({ deprecated: e.target.checked })} />Deprecated: nobody should start using this schema</label>
    </div>
  );

}

// ── Versions ───────────────────────────────────────────────
function Versions({ catalog, schema, missing, onChange, onOpen }: {
  catalog: Catalog; schema: CatalogSchema; missing: Set<string>; onChange(patch: Partial<CatalogSchema>): void; onOpen(v: CatalogVersion): void;
}) {

  const [open, setOpen] = useState<number | null>(null);
  const set = (i: number, patch: Partial<CatalogVersion>) => onChange({ versions: schema.versions.map((v, n) => (n === i ? { ...v, ...patch } : v)) });

  const add = () => {

    const version = nextVersion(highestVersion(schema), 'minor');
    onChange({ versions: [{ version, ...versionDefaults(catalog, schema, version), released: today(), deprecated: false, breaking: false, examples: [] }, ...schema.versions],
      ...(schema.versions.length ? {} : { latest_version: version, latest_major: versionDefaults(catalog, schema, version).major }) });
    setOpen(0);

  };

  return (
    <>
      <ul className="reg-versions">
        {schema.versions.map((v, i) => {

          const latest = v.version === schema.latest_version;
          const other = otherVersion(v);
          const blocked = !v.source_path ? 'This version has no schema file' : missing.has(v.source_path) ? 'The schema file is not in the folder'
            : other ? `This entry points to the ${other} file. Fix the version first` : '';
          const text = (key: 'version' | 'major' | 'git_tag' | 'source_path' | 'url', label: string, wide = false) => (
            <label className={wide ? 'full' : ''}>{label}<input value={v[key] ?? ''} onChange={(e) => set(i, { [key]: e.target.value })} /></label>
          );
          return (
            <li key={i} className={open === i ? 'open' : ''}>
              <div className="reg-version">
                <button className="reg-toggle" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
                  {open === i ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  <strong>{v.version || '?'}</strong>
                  {latest && <span className="badge yes">latest</span>}
                  {v.breaking && <span className="badge breaking">breaking</span>}
                  {v.deprecated && <span className="badge old">deprecated</span>}
                  <span className="spacer" />
                  <span className="registry-date">{v.released}</span>
                </button>
                <button onClick={() => onOpen(v)} disabled={!!blocked} title={blocked || 'Open this version in the Schema panel'}>Open</button>
              </div>
              {open === i && (
                <div className="reg-fields">
                  {text('version', 'Version')}
                  <label>Released<input type="date" value={(v.released ?? '').slice(0, 10)} onChange={(e) => set(i, { released: e.target.value })} /></label>
                  {text('major', 'Major version')}
                  {text('git_tag', 'Git tag')}
                  {text('source_path', 'Schema file', true)}
                  {text('url', 'Link', true)}
                  <label>End of life<input type="date" value={(v.eol_date ?? '').slice(0, 10)} onChange={(e) => set(i, { eol_date: e.target.value || undefined })} /></label>
                  <label className="full">Example files, one per line<textarea rows={2} value={(v.examples ?? []).join('\n')} onChange={(e) => set(i, { examples: e.target.value ? e.target.value.split('\n') : [] })} /></label>
                  <label className="check"><input type="checkbox" checked={!!v.breaking} onChange={(e) => set(i, { breaking: e.target.checked })} />Breaking change</label>
                  <label className="check"><input type="checkbox" checked={!!v.deprecated} onChange={(e) => set(i, { deprecated: e.target.checked })} />Deprecated</label>
                  <div className="btn-row full">
                    <button onClick={() => onChange({ latest_version: v.version, latest_major: versionDefaults(catalog, schema, v.version).major })} disabled={latest}>Make latest</button>
                    <button onClick={() => set(i, versionDefaults(catalog, schema, v.version))} title="Set the major version, git tag, schema file and link to match the version number"><WandSparkles size={13} /> Fill in from version number</button>
                    <div className="spacer" />
                    <button className="danger" onClick={() => {

                      onChange({ versions: schema.versions.filter((_, n) => n !== i) }); setOpen(null);

                    }}><Trash2 size={13} /> Remove version</button>
                  </div>
                </div>
              )}
            </li>
          );

        })}
      </ul>
      <div className="btn-row">
        <button onClick={add}><Plus size={14} /> Add version</button>
        <span className="hint">To release the schema you are working on, use Promote in the Schema panel: it copies the file too.</span>
      </div>
    </>
  );

}
