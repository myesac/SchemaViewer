// ----------------------------------------------------------------------------------
//  Name:    ImpactDialog.tsx
//  Author:  Mark Casey
//
//  Purpose: Makes the impact report of a schema version: which definitions in the data files get new
//           errors with it. The report can be printed, and saved beside the change requests.
//
//  Exported API:
//   • ImpactDialog()               → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useState } from 'react';
import { ArrowLeft, CircleCheck, Printer, Save } from 'lucide-react';
import type { Candidates } from '../hooks/use-candidates';
import { useImpact } from '../hooks/use-impact';
import { impactHtml } from '../lib/impact-report';
import { printPage } from '../lib/print-page';
import { dataFiles } from '../lib/split-files';
import { count } from '../lib/text';
import type { Workspace } from '../lib/workspace';
import { BranchNote } from './CandidateNotes';
import { Modal } from './Dialogs';
import { DataFolder } from './InFolder';
import { PlainMarkdown } from './PlainMarkdown';
import { FolderGate, type GateProps } from './StartPage';
import { TickList } from './TickList';

interface Props { cand: Candidates; root: Workspace; version: string; data: GateProps; onClose(): void }

// ── Dialog ─────────────────────────────────────────────────
export function ImpactDialog({ cand, root, version, data, onClose }: Props) {

  const impact = useImpact(cand, root, version), { done } = impact;
  const draft = !!cand.schemas[version]?.draft, usable = data.workspace && !data.needsAccess;

  return (
    <Modal full title={`Impact of schema ${version}${draft ? ', a draft' : ''}`} onClose={onClose}>
      <div className="tool-body impact">
        {!usable ? <FolderGate {...data} /> : done ? <Report cand={cand} version={version} impact={impact} done={done} onClose={onClose} /> : <Choose version={version} impact={impact} data={data} onClose={onClose} />}
      </div>
    </Modal>
  );

}

// ── Choosing the data ──────────────────────────────────────
function Choose({ version, impact, data, onClose }: { version: string; impact: ReturnType<typeof useImpact>; data: GateProps; onClose(): void }) {

  const [picked, setPicked] = useState<string[] | null>(null);          // null = all
  const files = dataFiles(data.files, data.showSplit), paths = files.map((f) => f.path).filter((p) => !picked || picked.includes(p));

  return (
    <form className="impact-choose" onSubmit={(e) => {

      e.preventDefault(); void impact.run(data.workspace!, paths);

    }}>
      <p>Shows which definitions get new errors with schema {version}, compared with the version each of them names now.</p>
      <p className="hint">The data is checked as it is: nothing is converted or changed. {version.endsWith('.0.0') && 'With renamed or moved fields, that makes almost every definition invalid. To see what is left after the conversion, convert copies and choose the folder with those. '}Published releases are left out, as they stay as they are.</p>
      <div className="impact-files">
        <TickList title="The data files to look in" note={<DataFolder {...data} />} files={files} picked={paths} onPick={setPicked} />
      </div>
      <label className="impact-skip">Leave out these airlines (optional)<input value={impact.skip} disabled={!!impact.busy} placeholder="e.g. ZZ*, VIA" onChange={(e) => impact.setSkip(e.target.value)} /></label>
      {impact.error && <div className="err-text" role="alert">{impact.error}</div>}
      <div className="actions">
        <span className="hint" role="status">{impact.busy}</span>
        {impact.busy ? <button type="button" onClick={impact.cancel}>Stop</button> : <button type="button" onClick={onClose}>Close</button>}
        <button className="primary" disabled={!paths.length || !!impact.busy}>{paths.length ? `Look in ${count(paths.length, 'file')}` : 'Look in the files'}</button>
      </div>
    </form>
  );

}

// ── The result ─────────────────────────────────────────────
function Report({ cand, version, impact, done, onClose }: { cand: Candidates; version: string; impact: ReturnType<typeof useImpact>; done: NonNullable<ReturnType<typeof useImpact>['done']>; onClose(): void }) {

  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { checked, unread, releases, skipped } = done.impact;

  const save = async () => {

    setBusy(true); setError('');

    try {

      setSaved(await cand.saveReport(version, done.report));

    } catch (e) {

      setError((e as Error).message);

    }

    setBusy(false);

  };

  const back = <button type="button" disabled={busy} onClick={impact.again}><ArrowLeft size={14} /> Choose other files</button>;

  if (!checked.length) {

    return (
      <>
        <p role="status">No definitions were found in these files that schema {version} could be for.{releases > 0 && ` There are ${releases} published releases, which are left out.`}{skipped > 0 && ` ${count(skipped, 'definition')} of the airlines you leave out ${skipped === 1 ? 'was' : 'were'} found.`}{unread.length > 0 && ` Not valid JSON: ${unread.join(', ')}.`}</p>
        <div className="actions">{back}<button type="button" onClick={onClose}>Close</button></div>
      </>
    );

  }

  return (
    <>
      <div className="impact-report" role="region" aria-label="The report" tabIndex={0}><PlainMarkdown text={done.report} /></div>
      <BranchNote branch={cand.otherBranch} />
      {error && <div className="err-text" role="alert">{error}</div>}
      <div className="actions">
        {saved ? <span className="hint done-line" role="status"><CircleCheck size={14} /> Saved as {saved}. On the Candidates page you can send it to GitHub.</span> : <span className="hint">Saving makes a new file in {cand.folder}/{version}. An earlier report there stays as it is.</span>}
        {back}
        <button type="button" title="In the print window you can also choose “Save as PDF”" onClick={() => {

          const name = `Impact of schema ${version}`;
          printPage(impactHtml(name, done.report), name);

        }}><Printer size={14} /> Print…</button>
        {saved ? <button type="button" className="primary" onClick={onClose}>Done</button> : <button type="button" className="primary" disabled={busy} onClick={save}><Save size={14} /> {busy ? 'Saving…' : 'Save the report'}</button>}
      </div>
    </>
  );

}
