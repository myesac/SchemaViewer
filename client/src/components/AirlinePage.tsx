// ----------------------------------------------------------------------------------
//  Name:    AirlinePage.tsx
//  Author:  Mark Casey
//
//  Purpose: Page that takes a JSON file with several airlines to a released schema: split it
//           by ICAO, create the schema, check every file, save, and promote.
//
//  Exported API:
//   • AirlinePage()                → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useState, type ReactNode } from 'react';
import { AlertTriangle, ArrowRight, Check, CircleCheck, CircleX, FileJson, ListChecks, Rocket, Save, Scissors, WandSparkles } from 'lucide-react';
import type { Airlines } from '../hooks/use-airlines';
import { count, fileName } from '../lib/text';
import type { InferOptions } from '../lib/infer';
import type { SplitPlan } from '../lib/airline-files';
import { FolderGate, OptionList, fileOption, type GateProps } from './StartPage';
import { InferFields } from './ToolDialogs';

// ── Types ──────────────────────────────────────────────────
interface Props extends GateProps {
  air:        Airlines;
  schemaName: string;                                 // the open schema; '' = none
  schemaPath: string | undefined;
  onEdit(): void;                                     // to the schema editor
  onSave(): void;
  onPromote(): void;
}

type State = 'done' | 'now' | 'later' | 'failed';

// ── Constants ──────────────────────────────────────────────
const MAX_CAUSES = 12;
const MAX_NAMES = 12;

// ── Page ───────────────────────────────────────────────────
export function AirlinePage(p: Props) {

  const { air } = p;
  const [picked, setPicked] = useState(air.main);
  const usable = p.workspace && !p.needsAccess;

  return (
    <main className="start">
      <div className="start-in airlines">
        <h1>Create schema from an airline file</h1>
        {!usable && <FolderGate {...p} />}
        {usable && !air.main && (
          <>
            <p className="hint">Choose a file that holds several airlines by ICAO. Each airline gets its own file, and the schema is made from those.</p>
            <OptionList title="The main JSON file" icon={<FileJson size={14} />} options={p.files.filter((f) => f.kind === 'data').map(fileOption)} picked={picked}
              none="There are no data files in this folder." onPick={(o) => setPicked(o.value.path)} />
            <div className="actions"><button className="primary" disabled={!picked} onClick={() => air.choose(picked)}>Next <ArrowRight size={14} /></button></div>
          </>
        )}
        {usable && air.main && (
          <>
            <p className="main-file"><FileJson size={15} /> <strong>{air.main}</strong> <button className="link" disabled={!!air.busy} onClick={() => air.choose(undefined)}>choose another file</button></p>
            {air.error && <div className="reg-issue error"><CircleX size={14} /> {air.error} <button onClick={air.reload}>Try again</button></div>}
            {!air.source && !air.error && <p className="hint">Reading the file…</p>}
            {air.source && !air.plan && <div className="reg-issue warning"><AlertTriangle size={14} /> No airlines were found in this file. It needs an object with ICAOs as its keys, or a list whose items have an “icao” property.</div>}
            {air.plan && <Steps {...p} key={air.main} plan={air.plan} />}
          </>
        )}
      </div>
    </main>
  );

}

// ── Steps ──────────────────────────────────────────────────
function Step({ n, title, state, summary, children }: { n: number; title: string; state: State; summary: ReactNode; children?: ReactNode }) {

  return (
    <li className={`step ${state}`} aria-current={state === 'now' ? 'step' : undefined}>
      <span className="step-no">{state === 'done' ? <Check size={14} aria-label="Done" /> : n}</span>
      <div className="step-body">
        <h2>{title}</h2>
        <div className="step-text">{summary}</div>
        {children}
      </div>
    </li>
  );

}

function Steps({ air, plan, schemaName, schemaPath, onEdit, onSave, onPromote }: Props & { plan: SplitPlan }) {

  const { source, busy, mine, saved } = air;
  const result = plan.ready ? air.result : null;                 // a file that is about to be replaced was not checked
  const base = fileName(air.main!).replace(/\.json$/i, '');
  const [o, setO] = useState<InferOptions>({ required: 'present', formats: true, closed: false, enums: false, names: true,
    title: base.replace(/[-_]+/g, ' ').replace(/\b[a-z]/g, (c) => c.toUpperCase()) });
  const [again, setAgain] = useState(false);                  // create the schema once more
  const [remove, setRemove] = useState<string[]>([]);
  const by = (s: string) => plan.items.filter((x) => x.state === s);
  const fresh = by('new'), changed = by('changed'), toRemove = remove.filter((n) => plan.gone.includes(n));
  const todo = fresh.length + changed.length;
  const total = plan.items.length;
  const passed = plan.ready && !!result && result.failed.length === 0;
  const done = [plan.ready, mine, passed, saved, !!air.released];
  const now = done.indexOf(false);
  const state = (i: number): State => (done[i] ? 'done' : i === now ? 'now' : 'later');
  const main = (i: number) => (i === now ? 'primary' : '');
  const files = count(total, 'airline file');

  return (
    <ol className="steps">
      <Step n={1} title="Split by ICAO" state={state(0)} summary={plan.ready ? <>{files} in <code>{source!.folder}/</code> match the main file.</>
        : <>{count(total, 'airline')} found. Each gets a file in <code>{source!.folder}/</code>, for example <code>{plan.items[0]?.file ?? '…'}</code>.</>}>
        {source!.lists.length > 1 && (
          <label className="step-field">Airlines are in
            <select value={plan.list.id} disabled={!!busy} onChange={(e) => air.chooseList(e.target.value)}>
              {source!.lists.map((l) => <option key={l.id} value={l.id}>{l.label} ({l.entries.length})</option>)}
            </select>
          </label>
        )}
        {!plan.ready && todo < total && total > 0 && <p>{[fresh.length && `${fresh.length} new`, changed.length && `${changed.length} changed`, `${total - todo} unchanged`].filter(Boolean).join(' · ')}</p>}
        {changed.length > 0 && <div className="reg-issue warning"><AlertTriangle size={14} /> <span>These will be replaced with what is in the main file: <Names names={changed.map((x) => x.name)} /></span></div>}
        {plan.list.ignored.length > 0 && <div className="reg-issue warning"><AlertTriangle size={14} /> <span>No data in the main file, so no file: <Names names={plan.list.ignored} /></span></div>}
        {source!.bigNumbers && <div className="reg-issue warning"><AlertTriangle size={14} /> The main file has very large numbers. Their last digits can change in the airline files; use text for such values.</div>}
        {plan.gone.length > 0 && (
          <fieldset className="gone">
            <legend>{plan.gone.length === 1 ? 'This file is for an airline that is' : 'These files are for airlines that are'} not in the main file. Tick what to delete; the rest stays and is not checked or released.</legend>
            {plan.gone.map((n) => <label key={n} className="check"><input type="checkbox" checked={remove.includes(n)} onChange={(e) => setRemove(e.target.checked ? [...remove, n] : remove.filter((x) => x !== n))} />{n}</label>)}
          </fieldset>
        )}
        <details>
          <summary>Airlines ({total}{air.skipped.length > 0 && ` of ${plan.list.entries.length}`})</summary>
          <div className="icaos">
            {plan.list.entries.map(({ name }) => <label key={name} className="check"><input type="checkbox" disabled={!!busy} checked={!air.skipped.includes(name)} onChange={(e) => air.include(name, e.target.checked)} />{name}</label>)}
          </div>
        </details>
        {(todo > 0 || toRemove.length > 0) && (
          <div className="btn-row"><button className={main(0) || 'primary'} disabled={!!busy} onClick={() => air.split(toRemove)}><Scissors size={14} /> {busy
            || [todo && `Write ${count(todo, 'file')}`, toRemove.length && `${todo ? 'delete' : 'Delete'} ${toRemove.length}`].filter(Boolean).join(' and ')}</button></div>
        )}
      </Step>

      <Step n={2} title="Create the schema" state={state(1)} summary={mine ? <><strong>{schemaName}</strong> is open in the editor.</> : `One schema that fits ${total === 1 ? 'the airline' : `all ${total} airlines`}.`}>
        {plan.ready && (!mine || again) && (
          <>
            <div className="step-options"><InferFields value={o} onChange={setO} samples="airline" /></div>
            <div className="btn-row">
              <button className={main(1)} disabled={!!busy} onClick={async () => {

                await air.create(o); setAgain(false);

              }}><WandSparkles size={14} /> Create schema</button>
              {air.earlier && <button disabled={!!busy} onClick={() => air.openEarlier()}>Open {air.earlier.name} from last time</button>}
              {!mine && !air.earlier && schemaName && <button disabled={!!busy} onClick={air.useOpenSchema}>Use {schemaName}, which is open</button>}
              {again && <button onClick={() => setAgain(false)}>Cancel</button>}
            </div>
          </>
        )}
        {mine && !again && (
          <div className="btn-row">
            <button onClick={onEdit}>Edit the schema</button>
            {plan.ready && <button className="ghost" onClick={() => setAgain(true)}>Create it again…</button>}
          </div>
        )}
      </Step>

      <Step n={3} title="Check every file" state={result && !passed ? 'failed' : state(2)} summary={passed ? `All ${files} match the schema.`
        : result ? `${result.failed.length} of ${files} ${result.failed.length === 1 ? 'does' : 'do'} not match the schema.`
          : air.stale ? 'The schema or the files have changed since the last check.' : 'Every file in the sub-folder is checked against the schema.'}>
        {result && !passed && (
          <ul className="causes">
            {result.causes.slice(0, MAX_CAUSES).map((c) => (
              <li key={c.key}><CircleX size={14} /><div><strong>{c.message}</strong>{c.where && <code>{c.where}</code>}<div><Names names={c.names} onPick={air.openAirline} /></div></div></li>
            ))}
            {result.causes.length > MAX_CAUSES && <li className="hint">and {count(result.causes.length - MAX_CAUSES, 'more cause')}</li>}
            <li className="hint">Click an airline to see the errors in its file. Come back here with the Airline files tab.</li>
          </ul>
        )}
        {mine && plan.ready && <div className="btn-row"><button className={main(2)} disabled={!!busy} onClick={air.runCheck}><ListChecks size={14} /> {busy.startsWith('Checking') ? busy : result || air.stale ? 'Check again' : `Check ${files}`}</button></div>}
      </Step>

      <Step n={4} title="Save the schema" state={state(3)} summary={saved ? <>Saved as <code>{schemaPath}</code>.</> : mine && schemaPath ? <><code>{schemaPath}</code> has unsaved changes.</> : 'In your folder, as the working copy.'}>
        {mine && !saved && <div className="btn-row"><button className={main(3)} disabled={!!busy} onClick={onSave}><Save size={14} /> {schemaPath ? 'Save' : 'Save…'}</button></div>}
      </Step>

      <Step n={5} title="Promote to the registry" state={state(4)} summary={air.released ? <><CircleCheck size={14} /> {air.released} was released with its {files}.</>
        : 'Everything is read and checked once more. Then the schema and all airline files are released together, the files as examples.'}>
        {mine && <div className="btn-row"><button className={main(4)} disabled={!!busy || !passed || !saved || !plan.ready} title={passed && saved ? undefined : 'First, every file has to match and the schema has to be saved'} onClick={onPromote}><Rocket size={14} /> Promote…</button></div>}
      </Step>
    </ol>
  );

}

// Some names, with the rest behind a button.
function Names({ names, onPick }: { names: string[]; onPick?(name: string): void }) {

  const [all, setAll] = useState(false);
  const shown = all ? names : names.slice(0, MAX_NAMES);
  return (
    <span className="names">
      {shown.map((n, i) => <span key={n}>{onPick ? <button className="link" onClick={() => onPick(n)}>{n}</button> : n}{i < shown.length - 1 && ', '}</span>)}
      {shown.length < names.length && <> <button className="link" onClick={() => setAll(true)}>and {names.length - shown.length} more</button></>}
    </span>
  );

}
