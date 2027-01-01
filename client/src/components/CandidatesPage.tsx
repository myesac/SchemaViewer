// ----------------------------------------------------------------------------------
//  Name:    CandidatesPage.tsx
//  Author:  Mark Casey
//
//  Purpose: The Change requests page: the change requests for each schema version, with a tick beside
//           those that are in the schema.
//
//  Exported API:
//   • CandidatesPage()             → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, CircleAlert, CircleCheck, FolderOpen, Gavel, ListRestart, PencilLine, Plus, Printer, Search } from 'lucide-react';
import type { Candidates, CandidatesView } from '../hooks/use-candidates';
import type { RegistryState } from '../hooks/use-registry';
import type { Finding } from '../lib/candidate-check';
import { markKey, type Mark } from '../lib/candidate-marks';
import { cellsAfter, textProblem } from '../lib/candidate-files';
import { INDEX_FILE } from '../lib/candidate-index';
import { shortStatus } from '../lib/candidate-text';
import { askedIn, sectionOf, type Candidate, type CandidateGroup } from '../lib/candidates';
import type { Seg } from '../lib/schema-model';
import { count } from '../lib/text';
import { gapParts } from '../lib/text-gaps';
import type { Workspace } from '../lib/workspace';
import { BranchNote } from './CandidateNotes';
import { CommitBox } from './CommitBox';
import { DecideDialog } from './DecideDialog';
import { DecisionsDialog } from './DecisionsDialog';
import { EditTextDialog } from './EditTextDialog';
import { ImpactDialog } from './ImpactDialog';
import { LandDialog } from './LandDialog';
import { MenuButton } from './MenuButton';
import { MoveDialog } from './MoveDialog';
import { NewRequestDialog } from './NewRequestDialog';
import { PlainMarkdown } from './PlainMarkdown';
import { ReviewDialog } from './ReviewDialog';
import type { GateProps } from './StartPage';

// ── Types ──────────────────────────────────────────────────
interface Props {
  cand:       Candidates;
  root:       RegistryState;
  suggest:    Workspace | null;                    // the open folder, when it can be the root folder
  data:       GateProps;                           // the folder with the data files
  onSettings(): void;
  onShow(version: string, path: Seg[]): void;      // opens the schema of a version at a place
}

type Shared = Pick<Props, 'cand' | 'onShow'> & { onMove(c: Candidate): void; onDecide(c: Candidate): void };
type RowProps = Shared & { c: Candidate; group: CandidateGroup };

// ── Constants ──────────────────────────────────────────────
const VERDICTS = { partly: 'Partly applied', unsure: 'Have a look', missing: 'Not applied', applied: 'Applied' };
const IN_DRAFT = { partly: 'Partly in the draft', unsure: 'Have a look', missing: 'Not in the draft', applied: 'In the draft' };
const PLACE_PARTS = 3;           // how much of a place is shown

// ── Page ───────────────────────────────────────────────────
export function CandidatesPage(p: Props) {

  const { cand, root } = p;
  const [making, setMaking] = useState(false);
  const [reviewing, setReviewing] = useState<'print' | 'enter' | null>(null);

  return (
    <main className="start top">
      <div className="start-in candidates">
        <div className="cand-head">
          <h1>Change requests</h1>
          {cand.types.length > 1 && (
            <label className="cand-type">Schema
              <select value={cand.type.id} disabled={cand.busy} onChange={(e) => cand.choose(e.target.value)}>
                {cand.types.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
              </select>
            </label>
          )}
          {!!cand.groups?.length && (
            <div className="btn-row">
              <button disabled={cand.busy} title="Makes a change request with the next free number" onClick={() => setMaking(true)}><Plus size={14} /> New SCR…</button>
              <MenuButton label="Steering Review" title="The change requests that are not decided yet" icon={<Gavel size={14} />} disabled={cand.busy} sections={[[
                { label: 'Print the open requests…', icon: <Printer size={14} />, run: () => setReviewing('print') },
                { label: 'Enter the decisions…', icon: <PencilLine size={14} />, run: () => setReviewing('enter') },
              ]]} />
              <button disabled={cand.busy} title="Checks every request again, also the completed ones" onClick={cand.fullReview}><ListRestart size={14} /> Full Review</button>
            </div>
          )}
        </div>
        {root.ws && root.ready && cand.groups?.length ? <List {...p} groups={cand.groups} /> : root.ws && root.ready && cand.groups !== undefined && !cand.type.main ? <None cand={cand} onNew={() => setMaking(true)} /> : <Gate {...p} />}
        {making && <NewRequestDialog cand={cand} onClose={() => setMaking(false)} />}
        {reviewing === 'print' && <ReviewDialog cand={cand} onClose={() => setReviewing(null)} />}
        {reviewing === 'enter' && <DecisionsDialog cand={cand} onClose={() => setReviewing(null)} />}
      </div>
    </main>
  );

}

// A schema that nobody has asked a change for yet.
function None({ cand, onNew }: { cand: Candidates; onNew(): void }) {

  return (
    <div className="gate">
      <p>There are no change requests for {cand.type.title} yet. The first one goes in <code>{cand.folder}</code>, with its own index.</p>
      <div className="btn-row"><button className="primary" disabled={cand.busy} onClick={onNew}><Plus size={14} /> New SCR…</button></div>
      {cand.toCommit.paths.length > 0 && <p className="hint">Changes to the requests of another schema are not on GitHub yet. Choose that schema above to send them.</p>}
    </div>
  );

}

// What has to be done before there is a list.
function Gate({ cand, root, suggest, onSettings }: Props) {

  const { ws } = root;

  if (ws && root.needsAccess) {

    return (
      <div className="gate">
        <p>The browser needs your OK to use “{ws.name}” again. If offered, choose <strong>Allow on every visit</strong> to stop being asked.</p>
        <div className="btn-row"><button className="primary" onClick={root.reconnect}><FolderOpen size={14} /> Reconnect “{ws.name}”</button></div>
      </div>
    );

  }

  if (ws) {

    return cand.groups === undefined ? <p className="hint">{cand.busy ? 'Reading the change requests…' : ''}</p> : (
      <div className="gate">
        <p>{cand.groups ? `There are no SCR files in “${ws.name}/${cand.folder}”.` : `There is no folder “${cand.folder}” in “${ws.name}”.`} The change requests of a schema belong in its own folder, beside its versions. Move them there, or choose another folder in the settings.</p>
        <div className="btn-row"><button className="primary" onClick={onSettings}>Open the settings…</button></div>
      </div>
    );

  }

  return (
    <div className="gate">
      <p>Choose the root folder: the one that contains <code>{cand.folder}</code>, usually <code>adf-schemas</code>. It is remembered for next time, and the files stay on your computer.</p>
      <div className="btn-row">
        {suggest && <button className="primary" onClick={() => root.use(suggest)}><FolderOpen size={14} /> Use “{suggest.name}”</button>}
        <button className={suggest ? '' : 'primary'} onClick={onSettings}><FolderOpen size={14} /> Choose folders…</button>
      </div>
    </div>
  );

}

// ── List ───────────────────────────────────────────────────
function List({ cand, root, data, groups, onSettings, onShow }: Props & { groups: CandidateGroup[] }) {

  const { view, marks, change, toLand, toCommit } = cand;
  const [landing, setLanding] = useState(false);
  const [moving, setMoving] = useState<Candidate | null>(null);
  const [deciding, setDeciding] = useState<Candidate | null>(null);
  const [impactOf, setImpactOf] = useState<string | null>(null);          // a version
  const q = view.filter.trim().toLowerCase();
  const isDone = (c: Candidate) => !!marks[markKey(c)]?.done;
  // A draft can still change, so it does not count yet.
  const inVersions = groups.filter((g) => g.kind === 'version' && !cand.schemas[g.folder]?.draft).flatMap((g) => g.items), done = inVersions.filter(isDone).length;

  const fits = (g: CandidateGroup, c: Candidate) => (view.show === 'all' || (view.show === 'done' ? g.kind === 'version' && isDone(c) : g.kind !== 'closed' && !isDone(c)))
    && `${c.id} ${c.title} ${c.status}`.toLowerCase().includes(q);

  const shown = groups.map((g) => ({ g, items: g.items.filter((c) => fits(g, c)) })).filter((x) => x.items.length);

  return (
    <>
      <p className="hint">Change requests from “{root.ws!.name}/{cand.folder}” · <button className="link" onClick={onSettings}>use another folder</button></p>
      <p className={`files-verdict ${done === inVersions.length ? 'ok' : ''}`} role="status">
        {done === inVersions.length ? <CircleCheck size={18} /> : <CircleAlert size={18} />}
        <strong>{!inVersions.length ? 'None is in a released version yet' : done === inVersions.length ? `All ${done} are in their schema` : `${done} of ${inVersions.length} are in their schema`}</strong>
        <span className="hint">{cand.busy ? 'Checking…' : cand.report || 'A completed one is not checked again until a Full Review.'}</span>
      </p>
      <BranchNote branch={cand.otherBranch} />
      {cand.blocked && <p className="hint cand-problem" role="alert"><CircleAlert size={14} /> {cand.blocked}</p>}
      {toLand.length > 0 && <p className="cand-note">{toLand.length === 1 ? '1 applied request does' : `${toLand.length} applied requests do`} not have the status “Landed” yet. <button disabled={cand.busy} onClick={() => setLanding(true)}>Update the status…</button></p>}
      {toCommit.paths.length > 0 && <CommitBox ws={root.ws!} paths={toCommit.paths} suggested={toCommit.message} quiet wait={cand.busy} onPushed={cand.pushed} />}
      <div className="cand-find">
        <label className="files-filter"><Search size={13} /><input placeholder="Filter by number, title or status" aria-label="Filter the change requests" value={view.filter} onChange={(e) => change({ filter: e.target.value })} /></label>
        <label>Show <select value={view.show} onChange={(e) => change({ show: e.target.value as CandidatesView['show'] })}>
          <option value="all">All</option>
          <option value="todo">Not applied yet</option>
          <option value="done">Applied</option>
        </select></label>
      </div>
      {shown.map(({ g, items }) => <Group key={g.folder} g={g} items={items} forced={!!q} cand={cand} onShow={onShow} onMove={setMoving} onDecide={setDeciding} onImpact={() => setImpactOf(g.folder)} />)}
      {!shown.length && <p className="hint">{q ? 'Nothing matches the filter.' : view.show === 'todo' ? 'Everything is applied.' : 'Nothing is applied yet.'}</p>}
      {landing && <LandDialog items={toLand} branch={cand.otherBranch} onSave={cand.land} onClose={() => setLanding(false)} />}
      {moving && <MoveDialog c={moving} cand={cand} onClose={() => setMoving(null)} />}
      {deciding && <DecideDialog c={deciding} cand={cand} onClose={() => setDeciding(null)} />}
      {impactOf && <ImpactDialog data={data} onClose={() => setImpactOf(null)} of={{
        root: root.ws!, released: cand.released, requests: cand.folder, version: impactOf, title: cand.schemaTitle, draft: !!cand.schemas[impactOf]?.draft, branch: cand.otherBranch,
        items: cand.groups?.find((g) => g.folder === impactOf)?.items ?? [], sending: 'On this page you can send it to GitHub.', save: (text) => cand.saveReport(impactOf, text),
      }} />}
      <EditText cand={cand} root={root.ws!.name} />
    </>
  );

}

// The text of a request, or the release notes of a version.
function EditText({ cand, root }: { cand: Candidates; root: string }) {

  const { editing: now } = cand;

  if (!now) {

    return null;

  }

  const common = { onSave: cand.saveEditing, onClose: cand.stopEditing };

  if (!('c' in now)) {

    return <EditTextDialog {...common} title={`Release notes of ${now.version}`} path={`${root}/${now.path}`} text={now.text} fresh={now.fresh} />;

  }

  const also = (text: string) => Object.entries(cellsAfter(now.c, text, cand.index)).map(([name, value]) => `${name[0].toUpperCase()}${name.slice(1)} “${value}”`).join(', ');

  return (
    <EditTextDialog {...common} title={`Edit ${now.c.id}`} path={`${root}/${cand.folder}/${now.c.folder}/${now.c.file}`} text={now.c.text} note={<BranchNote branch={cand.otherBranch} />}
      check={(text) => ({ problem: textProblem(now.c, text), also: also(text) && `Its row in ${INDEX_FILE} changes too: ${also(text)}.` })} />
  );

}

// @param forced - open, whatever the user chose, because something is searched for
function Group({ g, items, forced, cand, onShow, onMove, onDecide, onImpact }: Shared & { g: CandidateGroup; items: Candidate[]; forced: boolean; onImpact(): void }) {

  const { closed } = cand.view, open = forced || !closed.includes(g.folder), id = `cand-${g.folder}`;
  const draft = !!cand.schemas[g.folder]?.draft;
  const done = g.items.filter((c) => cand.marks[markKey(c)]?.done || (draft && cand.findings[markKey(c)]?.verdict === 'applied')).length;
  const about = g.kind === 'version' ? draft ? `not released yet, ${done} of ${g.items.length} in the draft` : `${done} of ${g.items.length} applied` : g.kind === 'closed' ? `${g.items.length}, added or dropped before` : `${g.items.length} open, not in a schema version yet`;

  return (
    <section className="cand-group" aria-labelledby={id}>
      <h2 id={id}>
        <button aria-expanded={open} onClick={() => cand.change({ closed: open ? [...closed, g.folder] : closed.filter((x) => x !== g.folder) })}>
          {open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}{g.kind === 'version' ? `Schema ${g.folder}` : g.folder[0].toUpperCase() + g.folder.slice(1)} <span className="hint">{about}</span>
        </button>
      </h2>
      {open && cand.problems[g.folder] && <p className="hint cand-problem"><CircleAlert size={14} /> {cand.problems[g.folder]}</p>}
      {open && (cand.schemas[g.folder] || cand.notes[g.folder]) && <VersionFiles version={g.folder} cand={cand} onImpact={onImpact} />}
      {open && <ul>{items.map((c) => <Row key={c.id + c.file} c={c} group={g} cand={cand} onShow={onShow} onMove={onMove} onDecide={onDecide} />)}</ul>}
    </section>
  );

}

// The files that go with a version: its release notes and the impact report.
function VersionFiles({ version, cand, onImpact }: { version: string; cand: Candidates; onImpact(): void }) {

  const notes = cand.notes[version], forNotes = cand.forNotes(version).length, edit = () => cand.startNotes(version);

  return (
    <div className="cand-note cand-release">
      {notes?.draft && <span>The release notes are not complete yet. <button disabled={cand.busy} onClick={edit}>Edit the release notes…</button></span>}
      {notes && !notes.draft && <button className="link" disabled={cand.busy} onClick={edit}>Edit the release notes…</button>}
      {forNotes > 0 && <span>There are no release notes for {version} yet. <button disabled={cand.busy} title={`From the ${count(forNotes, 'request')} in this schema. You can change the draft before the file is made.`} onClick={() => cand.draftNotes(version)}>Make a draft…</button></span>}
      {cand.schemas[version] && <button className="link" disabled={cand.busy} title="Which definitions in your data files get new errors with this version" onClick={onImpact}>Impact report…</button>}
    </div>
  );

}

// A tick without a name was made before the name was in the settings.
const who = (by: string) => (by === 'hand' ? 'by hand' : `by ${by}`);

function Row({ c, group, cand, onShow, onMove, onDecide }: RowProps) {

  const line = useRef<HTMLLIElement>(null);
  const key = markKey(c), mark = cand.marks[key], { open } = cand.view, isOpen = open.includes(key);
  const short = shortStatus(c.status), version = group.kind === 'version';
  const finding = cand.findings[key], draft = !!cand.schemas[c.folder]?.draft, inDraft = draft && !mark?.by && finding?.verdict === 'applied';
  const result = !version ? '' : mark?.by ? `${mark.done ? 'Applied' : 'Not applied'}, ${who(mark.by)}` : mark?.done ? 'Applied' : finding ? (draft ? IN_DRAFT : VERDICTS)[finding.verdict] : 'Not checked';
  const why = cand.blocked ? 'The ticks cannot be saved now' : inDraft ? 'It gets its tick when the version is released' : mark?.done ? 'Applied. Click to remove the tick.' : 'Click to tick it yourself';

  const wanted = cand.view.goTo === key, { change } = cand;

  useEffect(() => {

    if (wanted) {

      line.current?.scrollIntoView({ block: 'center' }); change({ goTo: undefined });

    }

  }, [wanted, change]);

  return (
    <li ref={line} className={isOpen ? 'open' : ''}>
      <div className="cand-row">
        {version ? <input type="checkbox" checked={!!mark?.done} disabled={!!cand.blocked || inDraft} aria-label={`${c.id} is applied`} title={why} onChange={(e) => cand.setDone(c, e.target.checked)} /> : <span />}
        <button className="cand-name" aria-expanded={isOpen} onClick={() => cand.change({ open: isOpen ? open.filter((x) => x !== key) : [...open, key] })}><code>{c.id}</code><span>{c.title.replace(/[`*]/g, '')}</span></button>
        <span className="cand-facts">
          {c.priority === 'High' && <span className="badge breaking">High</span>}
          {short && <span className="badge old" title={c.status}>{short}</span>}
          {result && <span className={`cand-result ${mark?.done || inDraft ? 'ok' : mark?.by || !finding || finding.verdict === 'missing' ? '' : 'wait'}`}>{result}</span>}
          {group.kind === 'open' && <button disabled={cand.busy} aria-label={`Assign ${c.id} to a version`} onClick={() => onMove(c)}>Assign…</button>}
        </span>
      </div>
      {isOpen && <Details c={c} group={group} mark={mark} finding={finding} cand={cand} onShow={onShow} onMove={onMove} onDecide={onDecide} />}
    </li>
  );

}

// "links › jira" for /properties/links/properties/jira
const placeText = (path: Seg[]) => {

  const names = path.filter((x) => x !== 'properties' && x !== 'fields');
  return (names.length > PLACE_PARTS ? '… › ' : '') + names.slice(-PLACE_PARTS).join(' › ');

};

function Details({ c, group, mark, finding, cand, onShow, onMove, onDecide }: RowProps & { mark?: Mark; finding?: Finding }) {

  const version = group.kind === 'version', canMove = version && !mark?.done && !/^landed/i.test(c.status), gaps = gapParts(c.text);
  const asked = askedIn(c.text), decision = sectionOf(c.text, 'decision'), schema = cand.schemas[c.folder];
  const [failed, setFailed] = useState('');
  const { look } = cand, missing = version && !!schema && !finding && !failed;

  // A completed one was not checked at this visit, so what the schema says is looked up now.
  useEffect(() => {

    if (missing) {

      look(c).catch((e: Error) => setFailed(e.message));

    }

  }, [missing, look, c]);

  return (
    <div className="cand-details">
      {version && (mark || finding) && (
        <div>
          <h3>In the {schema?.draft ? 'draft' : 'schema'}</h3>
          {mark?.by && <p>{mark.done ? 'Ticked' : 'Tick removed'} {who(mark.by)}{mark.on && ` on ${new Date(`${mark.on}T00:00`).toLocaleDateString([], { dateStyle: 'medium' })}`}.{finding && ` The check says: ${VERDICTS[finding.verdict].toLowerCase()}.`}</p>}
          {missing && <p className="hint">Reading the schema…</p>}
          {failed && <p className="err-text">{failed}</p>}
          {finding && finding.why.length > 0 && <p>{finding.why.join(' ')}</p>}
          {finding && finding.places.length > 0 && <ul className="cand-places">{finding.places.map((path) => <li key={path.join('/')}><button className="link" title={path.join('/')} onClick={() => onShow(c.folder, path)}>{placeText(path)}</button></li>)}</ul>}
        </div>
      )}
      {asked && <div><h3>What is asked</h3><PlainMarkdown text={asked} /></div>}
      {decision && <div><h3>Decision</h3><PlainMarkdown text={decision} /></div>}
      {gaps.length > 0 && <div><h3>Still to write</h3><p>{gaps.join(', ')}</p></div>}
      <div className="btn-row">
        <button disabled={cand.busy} onClick={() => cand.startText(c)}>Edit the text…</button>
        {group.kind !== 'closed' && <button disabled={cand.busy} onClick={() => onDecide(c)}>Record a decision…</button>}
        {canMove && <button disabled={cand.busy} onClick={() => onMove(c)}>Move to another version…</button>}
      </div>
      <details><summary>The whole file, {c.folder}/{c.file}</summary><PlainMarkdown text={c.text} /></details>
      {(c.priority || c.breaking) && <p className="hint">{[c.priority && `Priority: ${c.priority}`, c.breaking && `Breaking: ${c.breaking}`, c.status && `Status: ${c.status}`].filter(Boolean).join(' · ')}</p>}
    </div>
  );

}
