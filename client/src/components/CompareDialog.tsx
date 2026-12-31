// ----------------------------------------------------------------------------------
//  Name:    CompareDialog.tsx
//  Author:  Mark Casey
//
//  Purpose: Compares the result now with an earlier one, from another data file or an export.
//
//  Exported API:
//   • CompareDialog()              → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useState } from 'react';
import { ArrowLeft, FileJson, FolderOpen } from 'lucide-react';
import { compareResults, groupRows, readExport, rowsOf, type ResultRow } from '../lib/compare-results';
import { openLocalFile } from '../lib/files';
import { plain } from '../lib/text';
import type { Problem } from '../lib/validator';
import type { WorkspaceFile } from '../lib/workspace';
import { Modal } from './Dialogs';
import { Names } from './Names';
import { fileOption, OptionList } from './StartPage';

interface Props {
  dataName: string;
  files:    WorkspaceFile[];                   // the data files to choose from
  read(path: string): Promise<string>;
  checkOther(text: string): Promise<Problem[]>;
  allProblems(): Promise<Problem[]>;           // of the data that is open
  onProblem(p: Problem): void;
  onClose(): void;
}

const PARTS = [['fresh', 'New'], ['same', 'Still there'], ['fixed', 'Fixed']] as const;

// ── Component ──────────────────────────────────────────────
export function CompareDialog({ dataName, files, read, checkOther, allProblems, onProblem, onClose }: Props) {

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ name: string; parts: ReturnType<typeof compareResults> } | null>(null);

  const run = async (load: () => Promise<{ name: string; rows: ResultRow[] } | null>) => {

    setBusy(true); setError('');

    try {

      const before = await load();

      if (before) {

        setDone({ name: before.name, parts: compareResults(before.rows, rowsOf(await allProblems())) });

      }

    } catch (e) {

      setError((e as Error).message);

    }

    setBusy(false);

  };

  if (done) {

    return (
      <Modal wide title="What changed" onClose={onClose}>
        <div className="tool-body compare">
          <p>From <strong>{done.name}</strong> to <strong>{dataName}</strong>, checked with the same schema.</p>
          <div className="reg-facts">{PARTS.map(([k, label]) => <div key={k} className={`compare-${k}`}><strong>{done.parts[k].length}</strong><span>{label}</span></div>)}</div>
          <div className="compare-parts">
            {PARTS.filter(([k]) => done.parts[k].length > 0).map(([k, label], i) => (
              <details key={k} open={i === 0}>
                <summary>{label} ({done.parts[k].length})</summary>
                <ul className="causes">
                  {groupRows(done.parts[k]).map((g) => (
                    <li key={g.key}><div><strong>{g.message}</strong>{g.where && <code>{g.where}</code>}
                      <div><Names names={g.rows.map((r) => r.entry || r.place || 'the whole file')} onPick={k === 'fixed' ? undefined : (_, n) => onProblem(g.rows[n].problem!)} /></div></div></li>
                  ))}
                </ul>
              </details>
            ))}
            {PARTS.every(([k]) => !done.parts[k].length) && <p>Neither result has errors.</p>}
          </div>
          <div className="actions"><button onClick={() => setDone(null)}><ArrowLeft size={14} /> Compare with another</button><button className="primary" onClick={onClose}>Close</button></div>
        </div>
      </Modal>
    );

  }

  return (
    <Modal wide title="Compare results" onClose={onClose}>
      <div className="tool-body compare">
        <p>See what is fixed, new or still there in <strong>{dataName}</strong>. Choose the earlier version of the data, or a file you made with Export CSV.</p>
        <OptionList title="The earlier data" icon={<FileJson size={14} />} options={files.map(fileOption)} none="There are no data files in the open folder." onPick={(o) => busy || run(async () => ({ name: o.name, rows: rowsOf(await checkOther(plain(await read(o.value.path)))) }))} />
        <div className="btn-row"><button disabled={busy} onClick={() => run(async () => {

          const f = await openLocalFile('csv');
          return f && { name: f.name, rows: readExport(f.text) };

        })}><FolderOpen size={14} /> Choose an export (CSV)…</button></div>
        <div role="status">{busy ? 'Comparing…' : error && <span className="err-text">{error}</span>}</div>
      </div>
    </Modal>
  );

}
