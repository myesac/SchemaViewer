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
import { compareResults, readExport, rowsOf, type Changes, type ResultRow } from '../lib/compare-results';
import { openLocalFile } from '../lib/files';
import { plain } from '../lib/text';
import type { Problem } from '../lib/validator';
import type { WorkspaceFile } from '../lib/workspace';
import { ChangeParts } from './ChangeParts';
import { Modal } from './Dialogs';
import { fileOption, OptionList } from './StartPage';

interface Props {
  dataName: string;
  dataPath: string;                            // to find it in an export of several files; '' = in no file
  files:    WorkspaceFile[];                   // the data files to choose from
  read(path: string): Promise<string>;
  checkOther(text: string): Promise<Problem[]>;
  allProblems(): Promise<Problem[]>;           // of the data that is open
  onProblem(p: Problem): void;
  onClose(): void;
}

// ── Component ──────────────────────────────────────────────
export function CompareDialog({ dataName, dataPath, files, read, checkOther, allProblems, onProblem, onClose }: Props) {

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ name: string; parts: Changes } | null>(null);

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
          <ChangeParts parts={done.parts} namesOf={(rows) => rows.map((row) => ({ row, name: row.entry || row.place || 'the whole file' }))} onPick={(r) => onProblem(r.problem!)} />
          <div className="actions"><button onClick={() => setDone(null)}><ArrowLeft size={14} /> Compare with another</button><button className="primary" onClick={onClose}>Close</button></div>
        </div>
      </Modal>
    );

  }

  return (
    <Modal wide title="Compare results" onClose={onClose}>
      <div className="tool-body compare">
        <p>See what is fixed, new or still there in <strong>{dataName}</strong>. Choose the earlier version of the data, or a file you made with Export, as JSON.</p>
        <OptionList title="The earlier data" icon={<FileJson size={14} />} options={files.map(fileOption)} none="There are no data files in the open folder." onPick={(o) => busy || run(async () => ({ name: o.name, rows: rowsOf(await checkOther(plain(await read(o.value.path)))) }))} />
        <div className="btn-row"><button disabled={busy} onClick={() => run(async () => {

          const f = await openLocalFile();
          return f && { name: f.name, rows: readExport(f.text, dataPath) };

        })}><FolderOpen size={14} /> Choose an export (JSON)…</button></div>
        <div role="status">{busy ? 'Comparing…' : error && <span className="err-text">{error}</span>}</div>
      </div>
    </Modal>
  );

}
