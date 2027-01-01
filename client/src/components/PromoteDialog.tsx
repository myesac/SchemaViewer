// ----------------------------------------------------------------------------------
//  Name:    PromoteDialog.tsx
//  Author:  Mark Casey
//
//  Purpose: Releases the schema in the Schema panel: copies it to a version folder in
//           the registry and adds it to catalog.json, as a new version or a new schema.
//
//  Exported API:
//   • PromoteDialog()              → function
//   • Release                      → interface
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Bell, CircleCheck, CircleX, Plane, Rocket } from 'lucide-react';
import { CommitBox } from './CommitBox';
import { Modal } from './Dialogs';
import { NotifyDialog } from './NotifyDialog';
import { EditTextDialog } from './EditTextDialog';
import { ImpactDialog } from './ImpactDialog';
import { LostSubscribers } from './LostSubscribers';
import { RegistryGate } from './RegistryGate';
import { ReleaseRequests } from './ReleaseRequests';
import type { GateProps } from './StartPage';
import { SubscribersTable } from './SubscribersTable';
import type { RegistryState } from '../hooks/use-registry';
import type { Candidates } from '../hooks/use-candidates';
import { useReleaseRequests } from '../hooks/use-release-requests';
import { GitRepo, otherBranch } from '../lib/git/git';
import { checkCatalog, compareVersions, highestVersion, nextVersion, promote, schemaLike, slug, today, versionBefore, versionDefaults, writeRelease, type CatalogFile, type Promotion } from '../lib/registry';
import { reportNames } from '../lib/impact-compare';
import { lostKey, manyLost, withThem } from '../lib/lost-subscribers';
import { joinPath, type Places } from '../lib/places';
import { NOTES_FILE, releaseNotes } from '../lib/release-notes';
import { requestsIn, typeOf } from '../lib/schema-types';
import { findRefs } from '../lib/schema-edits';
import type { Doc } from '../lib/session';
import type { SchemaToCheck, SplitItem } from '../lib/airline-files';
import { count, fileName } from '../lib/text';
import type { Workspace } from '../lib/workspace';
import { writeTexts } from '../lib/write-texts';

// ── Types ──────────────────────────────────────────────────
interface Props {
  reg:         RegistryState;
  places:      Places;                                    // where the change requests and released schemas are
  suggest:     Workspace | null;
  doc:         Doc;
  schema:      SchemaToCheck;                             // the one in the Schema panel
  schemaValue: unknown;
  valid:       boolean;                                   // the schema has no errors
  checking:    boolean;                                   // the last check is not finished
  data:        { ok: boolean; text: string; fails: string } | null;      // how the open data compares with it
  release?:    Release;                                   // the airline files that go with the schema
  folder:      GateProps;                                 // the data files, for an impact report
  cand:        Pick<Candidates, 'saveReport' | 'toCommit' | 'sent'>;       // the change requests, which the report is saved with
  onPromoted(schemaId: string, name: string): void;
  onOpenRegistry(): void;
  onClose(): void;
}

export interface Release {
  main: string;                                           // the file they were split from
  verify(): Promise<SplitItem[]>;                         // the files, if everything agrees; else it throws
}

type Bump = 'major' | 'minor' | 'patch';

// ── Dialog ─────────────────────────────────────────────────
export function PromoteDialog(p: Props) {

  return (
    <Modal title="Promote schema to the ADF Registry" wide onClose={p.onClose}>
      <RegistryGate reg={p.reg} suggest={p.suggest}>{(file) => <Form {...p} file={file} />}</RegistryGate>
    </Modal>
  );

}

function Form({ reg, places, file, doc, schema, schemaValue, valid, checking, data, release, folder: dataFolder, cand, onPromoted, onOpenRegistry, onClose }: Props & { file: CatalogFile }) {

  const { catalog } = file, schemaText = schema.text;
  const info = (schemaValue && typeof schemaValue === 'object' ? schemaValue : {}) as { title?: unknown; description?: unknown };
  const base = (doc.path?.split('/').pop() ?? doc.name).replace(/(\.schema)?\.json$/i, '');

  // The schema this most likely belongs to: the one it was opened from, or one with the same file name.
  const [start] = useState(() => (doc.released ? catalog.schemas.findIndex((s) => s.id === doc.released!.schema) : schemaLike(catalog, doc.path ?? doc.name, info.title)));
  const [target, setTarget] = useState<number | null>(start < 0 ? null : start);
  const existing = target === null ? undefined : catalog.schemas[target];
  const highest = existing && highestVersion(existing);
  const [bump, setBump] = useState<Bump | null>('minor');
  const [version, setVersion] = useState(existing ? nextVersion(highest, 'minor') : '1.0.0');
  const [released, setReleased] = useState(today);
  const [breaking, setBreaking] = useState(false);
  const [latest, setLatest] = useState(true);
  const [title, setTitle] = useState(typeof info.title === 'string' && info.title ? info.title : base === 'Untitled' ? '' : base.replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase()));
  const [id, setId] = useState(slug(base === 'Untitled' ? title : base));
  const [folder, setFolder] = useState<string | null>(null);              // null = follow the ID
  const [description, setDescription] = useState(typeof info.description === 'string' ? info.description : '');
  const [owner, setOwner] = useState('');
  const [subscribers, setSubscribers] = useState(existing?.subscribers ?? []);
  const [agreed, setAgreed] = useState('');                    // to losing these subscribers; see lostKey()
  const [replace, setReplace] = useState(false);
  const [accepted, setAccepted] = useState(false);              // releasing it although the data does not match
  const [exists, setExists] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [hasNotes, setHasNotes] = useState(false);              // there are release notes for it already
  const [notifying, setNotifying] = useState(false);
  const [impactOn, setImpactOn] = useState<{ branch: string | null } | null>(null);      // the report is being made
  const checks = useRef<HTMLDivElement>(null);
  const [withNotes, setWithNotes] = useState(true);
  const [editing, setEditing] = useState<string | null>(null);         // the text of the release notes, as they are on disk
  const [done, setDone] = useState<{ id: string; paths: string[]; name: string; notes: string; reports: string[] } | null>(null);

  const promotion: Promotion = { schema: target, details: { id, title, description, owner, source_path: folder ?? `${id}-schemas` }, version, released, breaking, latest, subscribers };
  const next = promote(catalog, promotion);
  const lost = manyLost(catalog, next), sure = agreed === lostKey(lost);
  const at = target ?? catalog.schemas.length;
  const path = file.root + versionDefaults(catalog, next.schemas[at], version).source_path;
  const errors = checkCatalog(next, reg.missing).filter((i) => i.schema === at && i.severity === 'error').map((i) => i.message);
  const type = typeOf(next, places, next.schemas[at].id), candidates = joinPath(file.root, type?.candidates ?? requestsIn(places.released)), releasedIn = joinPath(file.root, type?.released ?? places.released);
  const requests = useReleaseRequests(path.startsWith(`${joinPath(releasedIn, version)}/`) ? reg.ws : null, candidates, version, schemaValue);
  const notesPath = joinPath(path.slice(0, path.lastIndexOf('/')), NOTES_FILE);
  const included = requests?.items.filter((c) => !requests.left.some((x) => x.c === c)) ?? [];
  const canNotes = included.length > 0 && !hasNotes;
  const relative = findRefs(schemaValue).filter((r) => !r.ref.startsWith('#') && !/^[a-z][a-z0-9+.-]*:/i.test(r.ref));

  useEffect(() => {

    let live = true;
    setReplace(false);
    reg.ws?.has(path).then((x) => live && setExists(x));
    reg.ws?.has(notesPath).then((x) => live && setHasNotes(x));

    return () => {

      live = false;

    };

  }, [path, notesPath, reg.ws]);

  const choose = (i: number | null) => {

    const s = i === null ? undefined : catalog.schemas[i];
    setTarget(i); setBump('minor'); setVersion(s ? nextVersion(highestVersion(s), 'minor') : '1.0.0'); setBreaking(false); setLatest(true); setSubscribers(s?.subscribers ?? []);

  };

  const pick = (b: Bump) => {

    setBump(b); setVersion(nextVersion(highest, b)); setBreaking(b === 'major'); setLatest(true);

  };

  const run = async () => {

    if (!reg.ws) {

      return;

    }

    setBusy(true); setError('');

    try {

      // The impact reports of this version that are not on GitHub yet go with it.
      const reports = cand.toCommit.paths.filter((x) => x.startsWith(`${joinPath(candidates, version)}/`) && reportNames([fileName(x)]).length > 0);

      // Read from disk and checked now, so what is released is what was checked.
      const items = await release?.verify() ?? [];
      const folder = `${path.slice(0, path.lastIndexOf('/'))}/examples`;
      const examples = items.map((x) => ({ path: `${folder}/${x.file}`, content: x.text }));
      const released = items.length ? promote(catalog, { ...promotion, examples: examples.map((x) => x.path.slice(file.root.length)) }) : next;

      const notes = canNotes && withNotes ? [{ path: notesPath, content: releaseNotes({
        title: next.schemas[at].title, version, previous: versionBefore(existing?.versions.map((v) => v.version) ?? [], version), released: promotion.released, breaking, url: versionDefaults(catalog, next.schemas[at], version).url, path: notesPath, catalog: file.path,
        folder: candidates, items: included,
      }) }] : [];

      await writeRelease(reg.ws, path, schemaText.endsWith('\n') ? schemaText : `${schemaText}\n`, replace, () => reg.save(released), examples, notes);
      setDone({ id: next.schemas[at].id, notes: notes[0]?.path ?? '', reports, paths: [path, file.path, ...examples.map((x) => x.path), ...notes.map((x) => x.path), ...reports], name: `${next.schemas[at].id} ${version}` });
      onPromoted(next.schemas[at].id, `${next.schemas[at].id} ${version}`);

    } catch (e) {

      setError((e as Error).message);
      setExists(await reg.ws.has(path));

    }

    setBusy(false);

  };

  const openNotes = async () => {

    setError('');

    try {

      setEditing(await reg.ws!.read(done!.notes));

    } catch (e) {

      setError((e as Error).message);

    }

  };

  const makeImpact = async () => setImpactOn({ branch: await otherBranch(new GitRepo((await reg.ws!.folder(file.root) ?? reg.ws!).root)).catch(() => null) });

  const examplePaths = done?.paths.slice(2).filter((x) => x !== done.notes && !done.reports.includes(x)) ?? [];

  if (done && reg.ws) {

    const told = catalog.schemas.find((s) => s.id === done.id)?.subscribers.length ?? 0;
    return (
      <div className="tool-body">
        <p className="done-line"><CircleCheck size={16} /> {done.name} is in the registry.</p>
        <ul className="promoted">{done.paths.slice(0, 2).map((x) => <li key={x}><code>{reg.ws!.name}/{x}</code></li>)}{examplePaths.length > 0 && <li>{count(examplePaths.length, 'airline file')} in <code>{reg.ws.name}/{examplePaths[0].slice(0, examplePaths[0].lastIndexOf('/'))}</code></li>}{[done.notes, ...done.reports].filter(Boolean).map((x) => <li key={x}><code>{reg.ws!.name}/{x}</code></li>)}</ul>
        {done.notes && <div className="btn-row"><span className="hint">The release notes are a draft.</span><button onClick={openNotes}>Edit the release notes…</button></div>}
        {error && <div className="err-text" role="alert">{error}</div>}
        <CommitBox ws={reg.ws} paths={done.paths} suggested={`Promote ${done.name}`} onPushed={() => cand.sent(done.paths)} />
        {told > 0 && <div className="btn-row"><button onClick={() => setNotifying(true)}><Bell size={14} /> Tell {count(told, 'subscriber')}…</button><span className="hint">Do this after the release notes are complete and everything is pushed.</span></div>}
        {notifying && <NotifyDialog ws={reg.ws} file={file} schema={done.id} onClose={() => setNotifying(false)} />}
        <div className="actions"><button onClick={onOpenRegistry}>Open the registry</button><button onClick={onClose}>Done</button></div>
        {editing !== null && <EditTextDialog title={`Release notes of ${done.name}`} path={`${reg.ws.name}/${done.notes}`} text={editing} onClose={() => setEditing(null)} onSave={async (text) => {

          await writeTexts(reg.ws!, [{ path: done.notes, before: editing, after: `${text.trimEnd()}\n` }]);
          setDone({ ...done, paths: [...done.paths] });          // there is something to push again

        }} />}
      </div>
    );

  }

  // The airline files are checked by themselves, and have to match.
  const mismatch = !release && data && !data.ok ? data.fails : '';
  const older = highest && compareVersions(version, highest) < 0;

  return (<>
    <form className="tool-body promote" onSubmit={(e) => {

      e.preventDefault(); run();

    }}>
      <div className="promote-checks" ref={checks} tabIndex={-1}>
        <span className={valid ? 'ok' : 'bad'}>{valid ? <CircleCheck size={14} /> : <CircleX size={14} />} {valid ? 'The schema is valid' : 'Fix the schema errors before promoting it'}</span>
        {release && <span className="ok"><Plane size={14} /> Released together with the airline files of {fileName(release.main)}, after they are checked once more</span>}
        {!release && data && <span className={data.ok ? 'ok' : 'warn'}>{data.ok ? <CircleCheck size={14} /> : <AlertTriangle size={14} />} {data.text}</span>}
        {relative.length > 0 && <span className="warn"><AlertTriangle size={14} /> It refers to other files ({relative[0].ref}), which are not copied</span>}
        {requests && <ReleaseRequests of={requests} version={version} onImpact={valid && !checking ? makeImpact : undefined} />}
      </div>

      <div className="seg" role="radiogroup" aria-label="Promote as">
        <button type="button" role="radio" aria-checked={target !== null} className={target !== null ? 'on' : ''} disabled={!catalog.schemas.length} onClick={() => target === null && choose(Math.max(0, start))}>New version of an existing schema</button>
        <button type="button" role="radio" aria-checked={target === null} className={target === null ? 'on' : ''} onClick={() => target !== null && choose(null)}>New schema</button>
      </div>

      <div className="reg-fields">
        {target !== null && (
          <label className="full">Schema
            <select value={target} onChange={(e) => choose(Number(e.target.value))}>
              {catalog.schemas.map((s, i) => <option key={i} value={i}>{s.title} (now {highestVersion(s) ?? 'no version'})</option>)}
            </select>
          </label>
        )}
        {target === null && (
          <>
            <label>Title<input value={title} required placeholder="e.g. Airline Prospects" onChange={(e) => {

              setTitle(e.target.value);

              if (!id || id === slug(title)) {

                setId(slug(e.target.value));

              }

            }} /></label>
            <label>ID<input value={id} required placeholder="e.g. airline-prospects" onChange={(e) => setId(e.target.value)} onBlur={() => setId(slug(id))} /></label>
          </>
        )}
        {highest && (
          <div className="full">
            <div className="seg" role="radiogroup" aria-label="Kind of change">
              {([['patch', 'Fix'], ['minor', 'Additions'], ['major', 'Breaking change']] as const).map(([b, label]) => (
                <button type="button" key={b} role="radio" aria-checked={bump === b} className={bump === b ? 'on' : ''} onClick={() => pick(b)}>{label} · {nextVersion(highest, b)}</button>
              ))}
            </div>
          </div>
        )}
        <label>Version<input value={version} required onChange={(e) => {

          setVersion(e.target.value.trim()); setBump(null);

        }} /></label>
        <label>Released<input type="date" value={released} required onChange={(e) => setReleased(e.target.value)} /></label>
        {highest && <label className="check"><input type="checkbox" checked={breaking} onChange={(e) => setBreaking(e.target.checked)} />Existing data may stop being valid (breaking)</label>}
        {highest && <label className="check"><input type="checkbox" checked={latest} onChange={(e) => setLatest(e.target.checked)} />Make this the latest version</label>}
      </div>
      {older && latest && <div className="reg-issue warning"><AlertTriangle size={14} /> {version} is older than {highest}, but would become the latest version</div>}

      {target === null && (
        <details>
          <summary>More options: description, owner and folder</summary>
          <div className="reg-fields more-fields">
            <label className="full">Description<textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
            <label>Owner<input value={owner} placeholder="e.g. solutions" onChange={(e) => setOwner(e.target.value)} /></label>
            <label>Folder<input value={folder ?? `${id}-schemas`} onChange={(e) => setFolder(e.target.value)} /></label>
          </div>
        </details>
      )}
      <details open={target === null}>
        <summary>Subscribers ({subscribers.length})</summary>
        <SubscribersTable value={subscribers} onChange={setSubscribers} others={catalog.schemas.filter((_, i) => i !== target)} />
      </details>

      <LostSubscribers lost={lost} sure={sure} onSure={(yes) => setAgreed(yes ? lostKey(lost) : '')} onKeep={(l) => setSubscribers(withThem(subscribers, l))} />
      {errors.map((m) => <div key={m} className="reg-issue error"><CircleX size={14} /> {m}</div>)}
      <p className="hint">Saves the schema to <code>{reg.ws?.name}/{path}</code> and adds it to <code>{file.path}</code>.{release && <> The airline files go in <code>examples</code> beside it.</>} Your working file is not changed.</p>
      {mismatch && <label className="check release-anyway"><input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />Release it although {mismatch}</label>}
      {canNotes && <label className="check"><input type="checkbox" checked={withNotes} onChange={(e) => setWithNotes(e.target.checked)} />Also write a draft of the release notes ({NOTES_FILE}) from the {included.length === 1 ? 'change request' : `${included.length} change requests`} in it</label>}
      {requests && hasNotes && <p className="hint">There are release notes for {version} already. They stay as they are.</p>}
      {exists && <label className="check"><input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />That file already exists: replace it</label>}
      {error && <div className="err-text">{error}</div>}
      <div className="actions">
        <button type="button" onClick={onClose}>Cancel</button>
        <button className="primary" disabled={!valid || checking || busy || errors.length > 0 || (exists && !replace) || (!!mismatch && !accepted) || (lost.length > 0 && !sure)}><Rocket size={14} /> {busy ? 'Promoting…' : checking ? 'Checking…' : 'Promote'}</button>
      </div>
    </form>
    {impactOn && requests && <ImpactDialog data={dataFolder} of={{
      root: reg.ws!, released: releasedIn, requests: candidates, version, title: next.schemas[at].title || 'Schema', draft: true, schema, items: requests.items,
      branch: impactOn.branch, sending: 'It goes to GitHub with the release, or from the Change requests page.', save: async (text) => {

        const name = await cand.saveReport(version, text, candidates);
        requests.reload();
        return name;

      },
    }} onClose={() => {

      // The button that opened it is gone when there is a report now.
      setImpactOn(null); checks.current?.focus();

    }} />}
  </>);

}
