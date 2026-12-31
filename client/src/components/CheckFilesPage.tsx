// ----------------------------------------------------------------------------------
//  Name:    CheckFilesPage.tsx
//  Author:  Mark Casey
//
//  Purpose: Checks data files with one schema, and shows one result for all of them. A single
//           file can be opened in the editor instead, with its errors.
//
//  Exported API:
//   • CheckFilesPage()             → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useState, type ReactNode } from 'react';
import { ArrowLeft, ArrowRight, Braces, CircleCheck, CircleX, Download, FileText, RefreshCw, Search, Undo2, WandSparkles } from 'lucide-react';
import type { SchemaFolder } from '../hooks/use-schema-folder';
import type { CheckFiles, PickedSchema } from '../hooks/use-check-files';
import { folderOf } from '../lib/last-files';
import type { ResultRow } from '../lib/compare-results';
import type { Since } from '../lib/last-results';
import { printPage, summaryHtml, summaryName } from '../lib/summary-page';
import { count, fileName } from '../lib/text';
import type { FileCause, FileResult } from '../lib/check-files';
import { MAX_FILES, type WorkspaceFile } from '../lib/workspace';
import { CommitBox } from './CommitBox';
import { ChangeParts } from './ChangeParts';
import { FixAllDialog } from './FixAllDialog';
import { Names } from './Names';
import { NewerWork } from './NewerWork';
import { FolderGate, OptionList, type GateProps } from './StartPage';

interface Props extends GateProps {
  several:  CheckFiles;
  schemaFolder: SchemaFolder;
  onBack(): void;
  unsaved?: string;                    // the path of the schema in the editor, when it has changes that are not saved
  onOpen(path: string, schema: PickedSchema): void;
}

// ── Constants ──────────────────────────────────────────────
const MAX_CAUSES = 12;

// ── Page ───────────────────────────────────────────────────
export function CheckFilesPage(p: Props) {

  const { several: s } = p;
  const usable = p.workspace && !p.needsAccess;

  return (
    <main className="start">
      <div className="start-in check-files">
        <button className="ghost check-back" onClick={p.onBack}><ArrowLeft size={14} /> Back</button>
        <h1>Check data files</h1>
        {!usable ? <FolderGate {...p} /> : s.done ? <Results {...p} done={s.done} /> : <Choose {...p} />}
      </div>
    </main>
  );

}

// ── Choosing ───────────────────────────────────────────────
function Choose({ several: s, schemaFolder: sf, files, workspace, unsaved, onOpenFolder, onOpen }: Props) {

  const data = files.filter((f) => f.kind === 'data');
  const picked = s.picked.filter((x) => data.some((f) => f.path === x));       // a file can be gone by now

  return (
    <>
      <div className="start-lists">
        <TickList note={<InFolder label={workspace!.name} truncated={workspace!.truncated} what="data" onChoose={onOpenFolder} />} files={data} picked={picked} onPick={s.setPicked} onOnly={s.schema && !s.busy ? (path) => onOpen(path, s.schema!) : undefined} />
        <OptionList title="2. The schema to check them with" note={(
          <>
            <InFolder label={sf.label} truncated={!!sf.from?.ws.truncated} what="schemas" onChoose={sf.choose} onUseData={sf.useData} />
            {sf.waiting && <p className="hint">The browser needs your OK to use “{sf.waiting.name}” again. <button className="link" onClick={sf.waiting.reconnect}>Reconnect</button></p>}
          </>
        )} icon={<Braces size={14} />} options={s.schemas} picked={s.schema?.id}
        none="There are no schemas in this folder. Use another folder, or create one from your data." onPick={s.setSchema} />
      </div>
      {s.asLast && <p className="hint">Ticked as last time, with the new files in folders that were ticked completely.</p>}
      {unsaved && unsaved === s.schema?.id && <p className="hint">This schema has changes that are not saved. The files are checked with the saved one.</p>}
      <div className="actions">{s.cancel && <button onClick={s.cancel}>Cancel</button>}<button className="primary" disabled={!picked.length || !s.schema || !!s.busy} onClick={() => s.run(picked, s.schema!)}>{s.busy || (picked.length ? `Check ${count(picked.length, 'file')}` : 'Check the files')} <ArrowRight size={14} /></button></div>
    </>
  );

}

// Which folder a list is from.
function InFolder({ label, truncated, what, onChoose, onUseData }: { label: string; truncated: boolean; what: string; onChoose(): void; onUseData?(): void }) {

  return (
    <p className="hint in-folder">
      {label && <>Files in “{label}” · </>}<button className="link" aria-label={`${label ? 'use another folder' : 'Choose a folder'} for the ${what}`} onClick={onChoose}>{label ? 'use another folder' : 'Choose a folder'}</button>
      {onUseData && <> · <button className="link" onClick={onUseData}>use the data folder</button></>}
      {truncated && ` · only the first ${MAX_FILES.toLocaleString()} JSON files are listed`}
    </p>
  );

}

// A tick box for files, half ticked when only some of them are.
function TickAll({ label, paths, picked, onPick }: { label: string; paths: string[]; picked: Set<string>; onPick(paths: string[], on: boolean): void }) {

  const n = paths.filter((x) => picked.has(x)).length;
  return (
    <label className="check tick-all">
      <input type="checkbox" checked={n > 0 && n === paths.length} disabled={!paths.length} onChange={(e) => onPick(paths, e.target.checked)} ref={(el) => {

        if (el) {

          el.indeterminate = n > 0 && n < paths.length;

        }

      }} />
      <span>{label}</span> <span className="hint">{n ? `${n} of ${paths.length}` : paths.length}</span>
    </label>
  );

}

// @param onOnly - checks one file in the editor, whatever is ticked; none until a schema is chosen
function TickList({ note, files, picked, onPick, onOnly }: { note: ReactNode; files: WorkspaceFile[]; picked: string[]; onPick(paths: string[]): void; onOnly?(path: string): void }) {

  const [filter, setFilter] = useState('');
  const q = filter.trim().toLowerCase(), ticked = new Set(picked);
  const shown = files.filter((f) => f.path.toLowerCase().includes(q));
  const folders = [...new Set(shown.map((f) => folderOf(f.path)))];

  const change = (paths: string[], on: boolean) => onPick(on ? [...new Set([...picked, ...paths])] : picked.filter((x) => !paths.includes(x)));

  return (
    <section className="start-list" aria-label="1. The data files to check">
      <h2>1. The data files to check</h2>
      {note}
      {files.length > 8 && <label className="files-filter"><Search size={13} /><input placeholder="Filter by name or folder" aria-label="Filter the data files" value={filter} onChange={(e) => setFilter(e.target.value)} /></label>}
      {shown.length > 0 && <TickAll label={q ? 'All that match' : 'All files'} paths={shown.map((f) => f.path)} picked={ticked} onPick={change} />}
      <div className="tick-folders">
        {folders.map((d) => {

          const inside = shown.filter((f) => folderOf(f.path) === d);
          return (
            <fieldset key={d}>
              <legend className="sr-only">{d || 'This folder'}</legend>
              <TickAll label={d || 'This folder'} paths={inside.map((f) => f.path)} picked={ticked} onPick={change} />
              {inside.map((f) => (
                <div key={f.path} className="tick-row">
                  <label className="check tick-file"><input type="checkbox" checked={ticked.has(f.path)} onChange={(e) => change([f.path], e.target.checked)} />{fileName(f.path)}</label>
                  <button className="ghost small" disabled={!onOnly} aria-label={`Check only this: ${f.path}`} title={onOnly ? 'Open this file in the editor with its errors. The ticks stay as they are.' : 'Choose a schema first'} onClick={() => onOnly?.(f.path)}>Check only this</button>
                </div>
              ))}
            </fieldset>
          );

        })}
      </div>
      {!shown.length && <p className="hint">{files.length ? 'Nothing matches the filter.' : 'There are no data files in this folder.'}</p>}
      {q && picked.length > 0 && <p className="hint">{count(picked.length, 'file')} ticked, also those the filter hides.</p>}
    </section>
  );

}

// ── Result ─────────────────────────────────────────────────
const resultText = (f: FileResult) => f.note ?? (f.entries ? `${f.entries.total - f.entries.invalid} of ${f.entries.total} entries match` : f.ok ? 'Matches' : 'Does not match');

function SinceLast({ since, label, onOpen, onForget }: { since: Since; label(path: string): string; onOpen(path: string): void; onForget(): void }) {

  const { parts, files, without } = since;

  // Each file once, with how many; for a single file the entries say more.
  const namesOf = (rows: ResultRow[]) => {

    if (files === 1) {

      return rows.map((row) => ({ row, name: row.entry || row.place || 'the whole file' }));

    }

    const perFile = new Map<string, { row: ResultRow; n: number }>();

    for (const row of rows) {

      const f = perFile.get(row.file!);
      f ? f.n++ : perFile.set(row.file!, { row, n: 1 });

    }

    return [...perFile.values()].map(({ row, n }) => ({ row, name: n > 1 ? `${label(row.file!)} (${n})` : label(row.file!) }));

  };

  return (
    <section className="files-part compare" aria-labelledby="files-since">
      <h2 id="files-since">Since {since.together ? 'the check of' : 'the last check of each file, from'} {new Date(since.from).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</h2>
      <ChangeParts parts={parts} namesOf={namesOf} onPick={(r) => onOpen(r.file!)} closed />
      {since.schemaChanged && <p className="hint">The schema has changed as well, which can be why errors are new or gone.</p>}
      {without.length > 0 && <p className="hint">Not checked before, so not compared: <Names names={without.map(label)} /></p>}
      <p className="hint">The errors of the last check are kept in this browser only, without the values. <button className="link" onClick={onForget}>Forget them</button></p>
    </section>
  );

}

function Results({ several: s, workspace, done, onOpen }: Props & { done: NonNullable<CheckFiles['done']> }) {

  const { files, causes, schema } = done;
  const [fixing, setFixing] = useState<FileCause | null>(null);
  const wrong = files.filter((f) => !f.ok);

  const summary = () => {

    const about = { folder: workspace!.name, schema: schema.name, at: done.at, files, causes, since: done.since };
    printPage(summaryHtml(about), summaryName(about));

  };

  // Only the name, unless two of the files have the same one.
  const twice = new Set(files.map((f) => fileName(f.path)).filter((n, i, all) => all.indexOf(n) !== i));
  const label = (path: string) => (twice.has(fileName(path)) ? path : fileName(path));

  return (
    <>
      <p className={`files-verdict ${wrong.length ? 'bad' : 'ok'}`} role="status">
        {wrong.length ? <CircleX size={18} /> : <CircleCheck size={18} />}
        <strong>{wrong.length ? `${files.length - wrong.length} of ${count(files.length, 'file')} match the schema` : files.length === 1 ? 'The file matches the schema' : `All ${files.length} files match the schema`}</strong>
        <span className="hint">{schema.name} · checked at {new Date(done.at).toLocaleTimeString([], { timeStyle: 'short' })}</span>
      </p>
      <div className="btn-row">
        <button disabled={!!s.busy} onClick={s.again}><ArrowLeft size={14} /> Choose other files</button>
        <button disabled={!!s.busy} onClick={() => s.run(files.map((f) => f.path), schema)}><RefreshCw size={14} /> {s.busy || 'Check again'}</button>
        {s.cancel && <button onClick={s.cancel}>Cancel</button>}
        {wrong.length > 0 && <button disabled={!!s.busy} onClick={s.exportCsv}><Download size={14} /> Export CSV</button>}
        <button disabled={!!s.busy} title="One page to share. In the print window, choose “Save as PDF”." onClick={summary}><FileText size={14} /> Summary (PDF)…</button>
      </div>
      <NewerWork ws={workspace!} asked={done.at} changed={s.toCommit.paths.length > 0} disabled={!!s.busy} onPulled={s.pulled} />
      {s.saved && <p className="files-saved" role="status">Changed {count(s.saved.places, 'place')} in {count(s.saved.changes.length, 'file')} and saved {s.saved.changes.length === 1 ? 'it' : 'them'}. <button disabled={!!s.busy} onClick={s.putBack}><Undo2 size={14} /> Put {s.saved.changes.length === 1 ? 'the file' : 'the files'} back</button></p>}
      {s.toCommit.paths.length > 0 && <CommitBox ws={workspace!} paths={s.toCommit.paths} suggested={s.toCommit.message} quiet wait={!!s.busy} onPushed={s.pushed} />}
      {done.since && <SinceLast since={done.since} label={label} onOpen={(path) => onOpen(path, schema)} onForget={s.forget} />}
      {causes.length > 0 && (
        <section className="files-part" aria-labelledby="files-causes">
          <h2 id="files-causes">Causes</h2>
          <ul className="causes">
            {causes.slice(0, MAX_CAUSES).map((c) => (
              <li key={c.key}><CircleX size={14} /><div><strong>{c.message}</strong>{c.where && <code>{c.where}</code>}<div><Names names={c.names.map(label)} onPick={(_, i) => onOpen(c.names[i], schema)} /></div></div>
                {c.fix && <button className="small fix" disabled={!!s.busy} aria-label={`Fix all: ${c.message}`} title="Correct this in every file at once" onClick={() => setFixing(c)}><WandSparkles size={13} /> Fix all…</button>}</li>
            ))}
            {causes.length > MAX_CAUSES && <li className="hint">and {count(causes.length - MAX_CAUSES, 'more cause')}, which are in the export</li>}
          </ul>
        </section>
      )}
      <section className="files-part" aria-labelledby="files-all">
        <h2 id="files-all">Files</h2>
        <p className="hint">Click a file to see its errors. Come back here with “Check data files” in the File menu.</p>
        <table className="reg-table">
          <thead><tr><th>File</th><th>Result</th><th>Errors</th></tr></thead>
          <tbody>
            {[...wrong, ...files.filter((f) => f.ok)].map((f) => (
              <tr key={f.path}>
                <td><button className="link" title={f.path} onClick={() => onOpen(f.path, schema)}>{label(f.path)}</button></td>
                <td><span className={`files-mark ${f.ok ? 'ok' : 'bad'}`}>{f.ok ? <CircleCheck size={14} /> : <CircleX size={14} />}{resultText(f)}</span></td>
                <td>{f.errors ? f.errors.toLocaleString() : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {fixing?.fix && <FixAllDialog fix={fixing.fix} message={fixing.message} fileLabel={label} busy={s.busy} onClose={() => s.busy || setFixing(null)}
        onApply={async (changes) => {

          if (await s.fix(changes, `${fixing.fix!.remove ? 'remove' : 'set'} ${fixing.fix!.what}`)) {

            setFixing(null);

          }

        }} />}
    </>
  );

}
