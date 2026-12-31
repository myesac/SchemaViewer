// ----------------------------------------------------------------------------------
//  Name:    RegistryPage.tsx
//  Author:  Mark Casey
//
//  Purpose: The ADF registry page: an overview of the schemas in catalog.json, and each
//           schema's versions, subscribers and details. Changes are checked while editing, shown as a
//           comparison before saving, and can then be committed and pushed.
//
//  Exported API:
//   • RegistryPage()               → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronRight, CircleCheck, CircleX, FolderOpen, Plus, Trash2, Undo2, WandSparkles } from 'lucide-react';
import { CommitBox } from './CommitBox';
import { DiffDialog } from './DiffDialog';
import { RegistryGate } from './RegistryGate';
import { SubscribersTable } from './SubscribersTable';
import type { RegistryState } from '../hooks/use-registry';
import {
  checkCatalog, findMissing, highestVersion, needsAttention, nextVersion, otherVersion, serializeCatalog, today, versionDefaults,
  type Catalog, type CatalogFile, type CatalogIssue, type CatalogSchema, type CatalogTab, type CatalogVersion,
} from '../lib/registry';
import type { Workspace } from '../lib/workspace';
import { count } from '../lib/text';

// ── Types ──────────────────────────────────────────────────
interface Props {
  reg:     RegistryState;
  suggest: Workspace | null;       // the open folder, if it has a registry in it
  active:  boolean;                // the page is on screen; it stays mounted so edits survive a look elsewhere
  theme:   'dark' | 'light';
  confirm(title: string, message: string, label: string): Promise<boolean>;
  onDirty(dirty: boolean): void;
  onOpenVersion(schema: CatalogSchema, version: CatalogVersion): void;
}

// A version taken out of the catalog, to put it back.
interface Removed { schema: number; at: number; version: CatalogVersion }

// ── Page ───────────────────────────────────────────────────
export function RegistryPage(p: Props) {

  return (
    <main className="registry-page" style={p.active ? undefined : { display: 'none' }}>
      <RegistryGate reg={p.reg} suggest={p.suggest}>{(file) => <Editor {...p} file={file} />}</RegistryGate>
    </main>
  );

}

// ── Editor ─────────────────────────────────────────────────
function Editor({ reg, file, active, theme, confirm, onOpenVersion, onDirty }: Props & { file: CatalogFile }) {

  const [draft, setDraft] = useState<Catalog>(file.catalog);
  const [sel, setSel] = useState(file.catalog.schemas.length === 1 ? 0 : -1);      // -1 = the overview
  const [tab, setTab] = useState<CatalogTab>('versions');
  const [review, setReview] = useState(false);
  const [saved, setSaved] = useState<{ text: string; paths: string[]; message: string } | null>(null);
  const [error, setError] = useState('');
  const [removed, setRemoved] = useState<Removed | null>(null);
  const dirty = draft !== file.catalog;
  // Files are looked up for the edited catalog, so a corrected path is checked at once.
  const [missing, setMissing] = useState(reg.missing);
  const issues = useMemo(() => checkCatalog(draft, missing), [draft, missing]);
  const errors = issues.filter((i) => i.severity === 'error');
  const schema = draft.schemas[sel] as CatalogSchema | undefined;

  useEffect(() => {

    setDraft(file.catalog); setRemoved(null);

  }, [file]);
  useEffect(() => {

    onDirty(dirty);

    return () => onDirty(false);

  }, [dirty, onDirty]);
  useEffect(() => {

    let live = true;

    if (reg.ws) {

      findMissing(reg.ws, { ...file, catalog: draft }).then((m) => live && setMissing(m));

    }

    return () => {

      live = false;

    };

  }, [reg.ws, file, draft]);

  // Closing the browser tab would lose the edits.
  useEffect(() => {

    if (!dirty) {

      return;

    }

    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', stay);

    return () => window.removeEventListener('beforeunload', stay);

  }, [dirty]);
  useEffect(() => {

    const key = (e: KeyboardEvent) => {

      if (active && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {

        e.preventDefault();

        if (dirty && !errors.length) {

          setReview(true);

        }

      }

    };

    window.addEventListener('keydown', key);

    return () => window.removeEventListener('keydown', key);

  });

  const mayLeave = async () => !dirty || confirm('Unsaved changes', 'Your changes to the registry have not been saved.', 'Discard changes');

  const change = (next: Catalog) => {

    setDraft(next); setSaved(null);

  };

  const update = (patch: Partial<CatalogSchema>) => change({ ...draft, schemas: draft.schemas.map((s, i) => (i === sel ? { ...s, ...patch } : s)) });

  const addSchema = () => {

    change({ ...draft, schemas: [...draft.schemas, { id: '', title: '', description: '', owner: '', status: 'draft', deprecated: false, source_path: '', documentation_url: '', subscribers: [], versions: [] }] });
    setSel(draft.schemas.length); setTab('details');

  };

  // Applies the correction a warning offers.
  const fix = (issue: CatalogIssue) => {

    const { version } = issue, about = draft.schemas[issue.schema];

    if (!about || !version) {

      return;

    }

    const right = versionDefaults(draft, about, version);
    const patch = issue.fix === 'latest' ? { latest_version: version, latest_major: right.major }
      : { versions: about.versions.map((v) => (v.version === version ? { ...v, ...right } : v)) };
    change({ ...draft, schemas: draft.schemas.map((s, i) => (i === issue.schema ? { ...s, ...patch } : s)) });

  };

  const removeSchema = async () => {

    if (schema && await confirm('Remove schema?', `Remove “${schema.title || schema.id || 'this schema'}”, its ${count(schema.versions.length, 'version')} and ${count(schema.subscribers.length, 'subscriber')} from the catalog? The schema files stay on disk.`, 'Remove')) {

      change({ ...draft, schemas: draft.schemas.filter((_, i) => i !== sel) }); setSel(-1); setRemoved(null);

    }

  };

  const discard = async () => {

    if (await confirm('Discard all changes?', 'Every change to the registry since you last saved it will be lost.', 'Discard changes')) {

      setDraft(file.catalog); setError(''); setRemoved(null); reg.reload();

    }

  };

  const removeVersion = (at: number) => {

    if (schema) {

      setRemoved({ schema: sel, at, version: schema.versions[at] }); update({ versions: schema.versions.filter((_, i) => i !== at) });

    }

  };

  const putBack = () => {

    if (schema && removed) {

      update({ versions: [...schema.versions.slice(0, removed.at), removed.version, ...schema.versions.slice(removed.at)] }); setRemoved(null);

    }

  };

  // Only while the file is as this page saved it: a schema promoted since brings its own offer, which
  // includes the schema file.
  const offer = !dirty && saved?.text === file.text ? saved : null;
  const mine = issues.filter((i) => i.schema === sel && i.tab === tab);
  const stamped = { ...draft, generated: `${today()}T00:00:00Z` };

  const save = async () => {

    try {

      await reg.save(stamped);
      setSaved({ text: serializeCatalog(stamped, file.text), paths: [file.path], message: 'Update the ADF schemas catalog' }); setError('');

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
        <button className={sel < 0 ? 'sel' : ''} aria-current={sel < 0} onClick={() => setSel(-1)}><strong>Overview</strong></button>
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
        {!schema && <Overview catalog={draft} issues={issues} onFix={fix} onSelect={(i, t) => {

          setSel(i); setTab(t ?? 'versions');

        }} />}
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
              {mine.filter((i) => tab !== 'versions' || !i.version || i.fix === 'latest').map((i, n) => (
                <div key={n} className={`reg-issue ${i.severity}`}>
                  {i.severity === 'error' ? <CircleX size={14} /> : <AlertTriangle size={14} />} {i.message}
                  {i.fix === 'latest' && <button className="small" onClick={() => fix(i)}>Make {i.version} latest</button>}
                </div>
              ))}
              {tab === 'versions' && removed?.schema === sel && (
                <div className="reg-issue removed">
                  <Trash2 size={14} /> Version {removed.version.version || '?'} was removed from the catalog. Its file stays on disk.
                  <button className="small" autoFocus onClick={putBack}><Undo2 size={13} /> Undo</button>
                </div>
              )}
              {tab === 'versions' && <Versions key={sel} catalog={draft} schema={schema} missing={missing} issues={mine.filter((i) => i.fix !== 'latest')} onFix={fix} onChange={update} onRemove={removeVersion} onOpen={(v) => onOpenVersion(schema, v)} />}
              {tab === 'subscribers' && <SubscribersTable value={schema.subscribers} onChange={(subscribers) => update({ subscribers })} others={draft.schemas.filter((_, i) => i !== sel)} />}
              {tab === 'details' && <Details schema={schema} onChange={update} />}
            </div>
          </>
        )}
      </section>

      <footer className="reg-foot">
        {error && <div className="err-text">{error}</div>}
        {offer && reg.ws && (
          <>
            <p className="done-line"><CircleCheck size={15} /> Saved {reg.ws.name}/{file.path}</p>
            <CommitBox ws={reg.ws} paths={offer.paths} suggested={offer.message} />
          </>
        )}
        {!offer && (
          <div className="actions">
            <span className="hint">{!dirty ? 'No unsaved changes' : errors.length ? `Fix ${count(errors.length, 'problem')} before saving` : 'Unsaved changes'}</span>
            <div className="spacer" />
            <button disabled={!dirty} onClick={discard}>Discard changes…</button>
            <button className="primary" disabled={!dirty || errors.length > 0} onClick={() => setReview(true)}>Review &amp; save…</button>
          </div>
        )}
      </footer>

      {review && <DiffDialog title="Review changes to catalog.json" theme={theme} left={{ label: 'On disk', text: file.text }} right={{ label: 'Your changes', text: serializeCatalog(stamped, file.text) }}
        action={{ label: 'Save catalog.json', run: save }} onClose={() => setReview(false)} />}
    </div>
  );

}

// ── Overview ───────────────────────────────────────────────
function Overview({ catalog, issues, onFix, onSelect }: { catalog: Catalog; issues: CatalogIssue[]; onFix(i: CatalogIssue): void; onSelect(i: number, tab?: CatalogTab): void }) {

  const todo = useMemo(() => needsAttention(issues), [issues]);
  const heading = useRef<HTMLHeadingElement>(null);

  const people = new Set(catalog.schemas.flatMap((s) => s.subscribers.map((x) => x.email.toLowerCase())));
  const versions = catalog.schemas.reduce((n, s) => n + s.versions.length, 0);
  const wrong = new Set(issues.map((i) => i.schema)).size;
  const facts = [
    [catalog.schemas.length, catalog.schemas.length === 1 ? 'schema' : 'schemas'], [versions, versions === 1 ? 'released version' : 'released versions'],
    [people.size, people.size === 1 ? 'person subscribed' : 'people subscribed'], [wrong, `${wrong === 1 ? 'schema' : 'schemas'} with problems`],
  ] as const;

  return (
    <div className="reg-body">
      <h1>ADF Registry</h1>
      {catalog.schemas.length > 0 && (
        <section className="attention" aria-labelledby="attention">
          <h2 id="attention" ref={heading} tabIndex={-1}>Needs attention{todo.length > 0 && ` (${todo.length})`}</h2>
          {!todo.length && <p className="done-line"><CircleCheck size={15} /> Nothing. No problems were found in the catalog.</p>}
          <ul>
            {todo.map((a, n) => {

              const { fix } = a, s = catalog.schemas[a.schema];
              return (
                <li key={n} className={`reg-issue ${a.severity}`}>
                  {a.severity === 'error' ? <CircleX size={14} aria-label="Error" /> : <AlertTriangle size={14} aria-label="Warning" />}
                  <div>
                    <button className="link" onClick={() => onSelect(a.schema, a.tab)}>{s.title || s.id || 'New schema'}</button>
                    <ul>{a.messages.map((m) => <li key={m}>{m}</li>)}</ul>
                  </div>
                  {fix && <button className="small" title={fix.fix === 'fill' ? 'Set the major version, git tag, schema file and link to match the version number' : undefined} onClick={() => {

                    // The button goes away with the problem, so the keyboard continues at the top of the list.
                    onFix(fix); heading.current?.focus();

                  }}>{fix.fix === 'latest' ? `Make ${fix.version} latest` : <><WandSparkles size={13} /> Fix {fix.version}</>}</button>}
                </li>
              );

            })}
          </ul>
        </section>
      )}
      <dl className="reg-facts">{facts.map(([n, label]) => <div key={label} className={label.endsWith('with problems') && n ? 'warn' : ''}><dd>{n}</dd><dt>{label}</dt></div>)}</dl>
      {!catalog.schemas.length && <p>The registry has no schemas yet. Add one, or promote a schema from the Schema panel.</p>}
      {catalog.schemas.length > 0 && (
        <table className="reg-table">
          <thead><tr><th>Schema</th><th>Status</th><th>Latest</th><th>Released</th><th>Subscribers</th><th>Problems</th></tr></thead>
          <tbody>
            {catalog.schemas.map((s, i) => {

              const wrong = issues.filter((x) => x.schema === i).length;
              return (
                <tr key={i}>
                  <td><button className="link" onClick={() => onSelect(i)}>{s.title || s.id || 'New schema'}</button></td>
                  <td>{s.deprecated ? <span className="badge old">deprecated</span> : s.status && <span className="badge yes">{s.status}</span>}</td>
                  <td>{s.latest_version ?? 'none'}</td>
                  <td className="reg-date">{s.versions.find((v) => v.version === s.latest_version)?.released}</td>
                  <td>{s.subscribers.length}</td>
                  <td className="reg-wrong">{wrong ? <div className="warning">{count(wrong, 'problem')}</div> : 'None'}</td>
                </tr>
              );

            })}
          </tbody>
        </table>
      )}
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
function Versions({ catalog, schema, missing, issues, onFix, onChange, onRemove, onOpen }: {
  catalog: Catalog; schema: CatalogSchema; missing: Set<string>; issues: CatalogIssue[]; onFix(i: CatalogIssue): void; onChange(patch: Partial<CatalogSchema>): void; onRemove(at: number): void; onOpen(v: CatalogVersion): void;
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
      <table className="reg-table">
        <thead><tr><th>Version</th><th>Status</th><th>Released</th><th>Schema file</th><th>Problems</th><th aria-label="Actions" /></tr></thead>
        <tbody>
          {schema.versions.map((v, i) => {

            const latest = v.version === schema.latest_version;
            const other = otherVersion(v);
            const blocked = !v.source_path ? 'This version has no schema file' : missing.has(v.source_path) ? 'The schema file is not in the folder'
              : other ? `This entry points to the ${other} file. Fix the version first` : '';
            const text = (key: 'version' | 'major' | 'git_tag' | 'source_path' | 'url', label: string, wide = false) => (
              <label className={wide ? 'full' : ''}>{label}<input value={v[key] ?? ''} onChange={(e) => set(i, { [key]: e.target.value })} /></label>
            );
            const wrong = issues.filter((x) => x.version === v.version);
            const fixable = wrong.find((x) => x.fix);
            return (
              <Fragment key={i}>
                <tr className={open === i ? 'open' : ''}>
                  <td>
                    <button className="reg-toggle" aria-expanded={open === i} title="Edit this version" onClick={() => setOpen(open === i ? null : i)}>
                      {open === i ? <ChevronDown size={14} /> : <ChevronRight size={14} />}<strong>{v.version || '?'}</strong>
                    </button>
                  </td>
                  <td>
                    {latest && <span className="badge yes">latest</span>}
                    {v.breaking && <span className="badge breaking">breaking</span>}
                    {v.deprecated && <span className="badge old">deprecated</span>}
                  </td>
                  <td className="reg-date">{v.released}</td>
                  <td className="reg-file" title={v.source_path}>{v.source_path?.split('/').slice(-2).join('/')}</td>
                  <td className="reg-wrong">
                    {wrong.map((x, n) => <div key={n} className={x.severity}>{x.message.replace(`${v.version} `, '').replace(`${v.version}: `, '')}</div>)}
                    {fixable && <button className="small" onClick={() => onFix(fixable)}><WandSparkles size={13} /> Fix</button>}
                  </td>
                  <td><button onClick={() => onOpen(v)} disabled={!!blocked} title={blocked || 'Open this version in the Schema panel'}>Open</button></td>
                </tr>
                {open === i && (
                  <tr className="open"><td colSpan={6}>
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

                          onRemove(i); setOpen(null);

                        }}><Trash2 size={13} /> Remove version</button>
                      </div>
                    </div>
                  </td></tr>
                )}
              </Fragment>
            );

          })}
        </tbody>
      </table>
      <div className="btn-row">
        <button onClick={add}><Plus size={14} /> Add version</button>
        <span className="hint">To release the schema you are working on, use Promote in the Schema panel: it copies the file too.</span>
      </div>
    </>
  );

}
