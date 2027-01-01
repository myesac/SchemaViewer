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
import { AlertTriangle, Bell, ChevronDown, ChevronRight, CircleCheck, CircleX, FolderOpen, Plus, Trash2, Undo2, WandSparkles } from 'lucide-react';
import { CommitBox } from './CommitBox';
import { DiffDialog } from './DiffDialog';
import { LostSubscribers } from './LostSubscribers';
import { MapView } from './MapView';
import { NotifyDialog } from './NotifyDialog';
import { PeopleTable } from './PeopleTable';
import { RegistryGate } from './RegistryGate';
import { SubscribersTable } from './SubscribersTable';
import { useNotices, type Notices } from '../hooks/use-notices';
import type { RegistryState } from '../hooks/use-registry';
import { lostKey, manyLost, withThem } from '../lib/lost-subscribers';
import { schemaOfFolder } from '../lib/notices';
import type { Places } from '../lib/places';
import { planRename, renamed, saveRename, type RenamePlan } from '../lib/schema-rename';
import { GitRepo, otherBranch } from '../lib/git/git';
import { BranchNote } from './CandidateNotes';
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
  places:  Places;
  onOpenRequests(type: string, key?: string): void;       // the Change requests page
  onRenamed(from: string, to: string): void;              // a schema was saved with another ID
}

type View = 'map' | 'list' | 'people';

// Subscribers that were added to a schema with the last save.
interface Added { id: string; title: string; emails: string[] }

// A version taken out of the catalog, to put it back.
interface Removed { schema: number; at: number; version: CatalogVersion }

// ── Which view ─────────────────────────────────────────────
const VIEW_KEY = 'schema-explorer.registry-view.v1';
const VIEWS = [['map', 'Map'], ['list', 'List'], ['people', 'Subscribers']] as const;

function loadView(): View {

  try {

    return VIEWS.find(([v]) => v === localStorage.getItem(VIEW_KEY))?.[0] ?? 'map';

  } catch {

    return 'map';

  }

}

// ── Page ───────────────────────────────────────────────────
export function RegistryPage(p: Props) {

  return (
    <main className="registry-page" style={p.active ? undefined : { display: 'none' }}>
      <RegistryGate reg={p.reg} suggest={p.suggest}>{(file) => <Editor {...p} file={file} />}</RegistryGate>
    </main>
  );

}

// ── Editor ─────────────────────────────────────────────────
function Editor({ reg, file, active, theme, places, confirm, onOpenVersion, onOpenRequests, onRenamed, onDirty }: Props & { file: CatalogFile }) {

  const [draft, setDraft] = useState<Catalog>(file.catalog);
  const [view, setView] = useState(loadView);
  const [sel, setSel] = useState(file.catalog.schemas.length === 1 ? 0 : -1);      // -1 = the overview
  const [tab, setTab] = useState<CatalogTab>('versions');
  const [review, setReview] = useState(false);
  const [saved, setSaved] = useState<{ text: string; paths: string[]; message: string; added: Added[] } | null>(null);
  const [notify, setNotify] = useState<{ schema: string; only?: string[] } | null>(null);
  const notices = useNotices(reg.ws, file, active);
  const [error, setError] = useState('');
  const [removed, setRemoved] = useState<Removed | null>(null);
  const [agreed, setAgreed] = useState('');               // to losing these subscribers; see lostKey()
  const dirty = draft !== file.catalog;
  const lost = useMemo(() => manyLost(file.catalog, draft), [file, draft]), sure = agreed === lostKey(lost);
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

          openReview();

        }

      }

    };

    window.addEventListener('keydown', key);

    return () => window.removeEventListener('keydown', key);

  });

  const show = (to: View) => {

    setView(to);

    try {

      localStorage.setItem(VIEW_KEY, to);

    } catch { /* storage is full or blocked: it is just not remembered */ }

  };

  const openList = (id: string, to: CatalogTab) => {

    setSel(draft.schemas.findIndex((s) => s.id === id)); setTab(to); show('list');

  };

  const mayLeave = async () => !dirty || confirm('Unsaved changes', 'Your changes to the registry have not been saved.', 'Discard changes');

  const change = (next: Catalog) => {

    setDraft(next); setSaved(null);

  };

  const update = (patch: Partial<CatalogSchema>) => change({ ...draft, schemas: draft.schemas.map((s, i) => (i === sel ? { ...s, ...patch } : s)) });

  // @param folder - a folder of schemas that is not in the catalog yet; its subscribers come next
  const addSchema = (folder = '') => {

    change({ ...draft, schemas: [...draft.schemas, folder ? schemaOfFolder(folder) : { id: '', title: '', description: '', owner: '', status: 'draft', deprecated: false, source_path: '', documentation_url: '', subscribers: [], versions: [] }] });
    setSel(draft.schemas.length); setTab(folder ? 'subscribers' : 'details');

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

  // What a new ID changes besides the catalog, shown before it is saved.
  const [rename, setRename] = useState<{ plan?: RenamePlan; branch?: string | null; error?: string }>({});

  const openReview = async () => {

    setRename({}); setReview(true);

    if (!reg.ws || !renamed(file.catalog, draft).length) {

      return;

    }

    try {

      const plan = await planRename(reg.ws, file, places, draft);
      setRename({ plan, branch: plan.moves.length ? await otherBranch(new GitRepo((await reg.ws.folder(file.root) ?? reg.ws).root)).catch(() => null) : null });

    } catch (e) {

      setRename({ error: (e as Error).message });

    }

  };

  const renames = renamed(file.catalog, draft), moved = rename.plan?.moves ?? [], relinked = rename.plan?.changes.filter((c) => /\.md$/i.test(c.path)).length ?? 0;
  const waitFor = rename.error ? 'Choose another folder first' : renames.length && !rename.plan ? 'Reading the change requests…' : lost.length && !sure ? 'Tick the box about the subscribers first' : undefined;

  const save = async () => {

    // Those who are new to a schema do not know its versions yet.
    const added = stamped.schemas.flatMap((s): Added[] => {

      const old = new Set(file.catalog.schemas.find((x) => x.id === s.id)?.subscribers.map((x) => x.email.toLowerCase()));
      const emails = s.subscribers.map((x) => x.email).filter((e) => !old.has(e.toLowerCase()));
      return emails.length && s.versions.length ? [{ id: s.id, title: s.title, emails }] : [];

    });

    try {

      // Planned again, as the files can have changed while the window was open.
      const paths = renames.length ? await saveRename(reg.ws!, await planRename(reg.ws!, file, places, draft), () => reg.save(stamped)) : [];

      if (!renames.length) {

        await reg.save(stamped);

      }

      renames.filter((r) => r.from !== r.to).forEach((r) => onRenamed(r.from, r.to));

      setSaved({ text: serializeCatalog(stamped, file.text), paths: [file.path, ...paths], message: 'Update the ADF schemas catalog', added }); setError('');

    } catch (e) {

      setError((e as Error).message);

    }

    setReview(false);

  };

  const told = (id: string) => notices.pending[id]?.length ?? 0;
  const cannotNotify = (s: CatalogSchema) => dirty || !s.subscribers.length;

  const mark = (i: number, t?: CatalogTab) => {

    const mine = issues.filter((x) => x.schema === i && (!t || x.tab === t));
    return mine.some((x) => x.severity === 'error') ? <CircleX size={13} className="bad" aria-label="Has errors" /> : mine.length ? <AlertTriangle size={13} className="warn" aria-label="Has warnings" /> : null;

  };

  return (
    <div className={`registry ${view}`}>
      <div className="reg-top">
        <div className="seg" role="group" aria-label="Show the registry as">{VIEWS.map(([v, label]) => <button key={v} aria-pressed={view === v} className={view === v ? 'on' : ''} onClick={() => show(v)}>{label}</button>)}</div>
        {view === 'map' && dirty && <span className="hint">The map shows the saved registry. Your unsaved changes are in List.</span>}
        <div className="spacer" />
        <button className="ghost" title={`Reading ${reg.ws?.name}/${file.path}`} onClick={async () => {

          if (await mayLeave()) {

            reg.choose();

          }

        }}><FolderOpen size={13} /> {reg.ws?.name}: change…</button>
      </div>
      {view === 'map' && <MapView ws={reg.ws} file={file} places={places} missing={reg.missing} pending={notices.pending} active={active} actions={{
        openVersion: onOpenVersion, openList, openRequests: onOpenRequests, notify: (id) => setNotify({ schema: id }), cannotNotify: dirty ? 'Save your changes first' : '',
        addSchema: () => {

          addSchema(); show('list');

        },
      }} />}
      {view === 'people' && <PeopleTable catalog={draft} onChange={change} onSelect={(i) => openList(draft.schemas[i].id, 'subscribers')} />}
      {view === 'list' && <nav className="reg-list" aria-label="Schemas">
        <button className={sel < 0 ? 'sel' : ''} aria-current={sel < 0} onClick={() => setSel(-1)}><strong>Overview</strong></button>
        {draft.schemas.map((s, i) => (
          <button key={i} className={i === sel ? 'sel' : ''} aria-current={i === sel} onClick={() => setSel(i)}>
            <strong>{s.title || s.id || 'New schema'}</strong>{mark(i)}
            <span>{s.latest_version ?? 'no version'} · {count(s.subscribers.length, 'subscriber')}</span>
          </button>
        ))}
        <button className="reg-add" onClick={() => addSchema()}><Plus size={14} /> New schema</button>
      </nav>}

      {view === 'list' && <section className="reg-main">
        {!schema && <Overview catalog={draft} issues={issues} notices={notices} dirty={dirty} onNotify={(id) => setNotify({ schema: id })} onAddFolder={addSchema} onFix={fix} onSelect={(i, t) => {

          setSel(i); setTab(t ?? 'versions');

        }} />}
        {schema && (
          <>
            <div className="reg-head">
              <h1>{schema.title || 'New schema'}</h1>
              {schema.status && <span className="badge yes">{schema.status}</span>}
              {schema.deprecated && <span className="badge old">deprecated</span>}
              <div className="spacer" />
              <button disabled={cannotNotify(schema)} title={dirty ? 'Save your changes first' : !schema.subscribers.length ? 'Add subscribers first' : 'Tell them what changed, or what the current versions are'} onClick={() => setNotify({ schema: schema.id })}>
                <Bell size={13} /> Notify subscribers…{told(schema.id) > 0 && <span className="count-dot" title={`${count(told(schema.id), 'change')} not announced yet`}>{told(schema.id)}</span>}
              </button>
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
      </section>}

      {(view !== 'map' || dirty || offer || error) && <footer className="reg-foot">
        {error && <div className="err-text">{error}</div>}
        {offer && reg.ws && (
          <>
            <p className="done-line"><CircleCheck size={15} /> Saved {reg.ws.name}/{file.path}</p>
            <CommitBox ws={reg.ws} paths={offer.paths} suggested={offer.message} />
            <div className="btn-row">
              {file.catalog.schemas.filter((s) => told(s.id) && s.subscribers.length).map((s) => <button key={s.id} onClick={() => setNotify({ schema: s.id })}><Bell size={13} /> Tell the subscribers of {s.title}: {count(told(s.id), 'change')}…</button>)}
              {offer.added.map((a) => <button key={a.id} onClick={() => setNotify({ schema: a.id, only: a.emails })}><Bell size={13} /> Send the current versions of {a.title} to {count(a.emails.length, 'new subscriber')}…</button>)}
            </div>
          </>
        )}
        {!offer && (
          <div className="actions">
            <span className="hint">{!dirty ? 'No unsaved changes' : errors.length ? `Fix ${count(errors.length, 'problem')} before saving` : 'Unsaved changes'}</span>
            <div className="spacer" />
            <button disabled={!dirty} onClick={discard}>Discard changes…</button>
            <button className="primary" disabled={!dirty || errors.length > 0} onClick={() => openReview()}>Review &amp; save…</button>
          </div>
        )}
      </footer>}

      {notify && reg.ws && file.catalog.schemas.some((s) => s.id === notify.schema) && <NotifyDialog ws={reg.ws} file={file} schema={notify.schema} only={notify.only} onChange={notices.reload} onClose={() => setNotify(null)} />}
      {review && <DiffDialog title="Review changes to catalog.json" theme={theme} left={{ label: 'On disk', text: file.text }} right={{ label: 'Your changes', text: serializeCatalog(stamped, file.text) }}
        action={{ label: 'Save catalog.json', run: save, wait: waitFor }}
        note={<>
          {rename.error && <div className="reg-issue error" role="alert"><CircleX size={14} /> {rename.error}</div>}
          {moved.length > 0 && <BranchNote branch={rename.branch ?? null} />}
          {moved.map((m) => <p key={m.from} className="rename-note">The change requests move along: <code>{m.from}</code> becomes <code>{m.to}</code> ({count(m.files.length, 'file')}).{relinked > 0 && ` Links to them are corrected in ${count(relinked, 'other file')}.`}</p>)}
          <LostSubscribers lost={lost} sure={sure} onSure={(yes) => setAgreed(yes ? lostKey(lost) : '')}
            onKeep={(l) => change({ ...draft, schemas: draft.schemas.map((s) => (s.id === l.schema ? { ...s, subscribers: withThem(s.subscribers, l) } : s)) })} /></>} onClose={() => setReview(false)} />}
    </div>
  );

}

// ── Overview ───────────────────────────────────────────────
function Overview({ catalog, issues, notices, dirty, onNotify, onAddFolder, onFix, onSelect }: {
  catalog: Catalog; issues: CatalogIssue[]; notices: Notices; dirty: boolean; onNotify(id: string): void; onAddFolder(folder: string): void; onFix(i: CatalogIssue): void; onSelect(i: number, tab?: CatalogTab): void;
}) {

  const todo = useMemo(() => needsAttention(issues), [issues]);
  const heading = useRef<HTMLHeadingElement>(null);
  const untold = catalog.schemas.filter((s) => notices.pending[s.id]?.length);
  const folders = notices.folders.filter((f) => !catalog.schemas.some((s) => s.source_path === f));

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
      <dl className="reg-facts">{facts.map(([n, label]) => <div key={label} className={label.endsWith('with problems') && n ? 'warn' : ''}><dd>{n}</dd><dt>{label}</dt></div>)}</dl>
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
      {(untold.length > 0 || folders.length > 0 || notices.error) && (
        <section className="attention" aria-labelledby="untold">
          <h2 id="untold">Subscribers</h2>
          {notices.error && <div className="err-text">{notices.error}</div>}
          <ul>
            {untold.map((s) => (
              <li key={s.id} className="reg-issue untold">
                <Bell size={14} />
                <div>
                  <button className="link" onClick={() => onSelect(catalog.schemas.indexOf(s), 'subscribers')}>{s.title || s.id}</button>
                  <ul><li>Not announced yet: {notices.pending[s.id].map((c) => c.short).join(', ')}</li></ul>
                </div>
                {s.subscribers.length ? <button className="small" disabled={dirty} title={dirty ? 'Save your changes first' : undefined} onClick={() => onNotify(s.id)}>Notify {count(s.subscribers.length, 'subscriber')}…</button>
                  : <button className="small" onClick={() => onSelect(catalog.schemas.indexOf(s), 'subscribers')}>Add subscribers</button>}
              </li>
            ))}
            {folders.map((f) => (
              <li key={f} className="reg-issue untold">
                <FolderOpen size={14} />
                <div><span>The folder <code>{f}</code> is not in the registry, so it has no subscribers.</span></div>
                <button className="small" onClick={() => onAddFolder(f)}>Add to the registry</button>
              </li>
            ))}
          </ul>
        </section>
      )}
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
