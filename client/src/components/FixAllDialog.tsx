// ----------------------------------------------------------------------------------
//  Name:    FixAllDialog.tsx
//  Author:  Mark Casey
//
//  Purpose: Corrects one cause of errors everywhere, in a table with a row for each place.
//
//  Exported API:
//   • FixAllDialog()               → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Save } from 'lucide-react';
import { readInput, type Change, type Fix, type FixInput, type FixRow } from '../lib/fix-all';
import { count } from '../lib/text';
import { Modal } from './Dialogs';

// ── Helpers ────────────────────────────────────────────────
const HINTS: Record<FixInput['kind'], string> = { choice: '', number: 'number', text: 'text', json: 'JSON or text' };

const short = (v: unknown) => {

  const s = v === undefined ? 'none' : JSON.stringify(v);
  return s.length > 80 ? `${s.slice(0, 79)}…` : s;

};

function ValueInput({ input, label, value, bad, onChange }: { input: FixInput; label: string; value: string; bad?: string; onChange(v: string): void }) {

  if (input.kind === 'choice') {

    return (
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">— choose —</option>
        {input.options.map((o, i) => <option key={i} value={JSON.stringify(o)}>{typeof o === 'string' ? o : JSON.stringify(o)}</option>)}
      </select>
    );

  }

  return <input aria-label={label} aria-invalid={!!bad || undefined} title={bad} className={bad ? 'bad' : ''} inputMode={input.kind === 'number' ? 'decimal' : undefined}
    placeholder={HINTS[input.kind]} value={value} onChange={(e) => onChange(e.target.value)} />;

}

// ── Component ──────────────────────────────────────────────
interface Props {
  fix:       Fix;
  message:   string;
  unlisted:  boolean;                          // there are more errors than are listed, so there can be more places
  fileLabel?(path: string): string;            // set when the places are in several files, which are then saved
  busy?:     string;
  onApply(changes: Change[]): void;
  onClose(): void;
}

export function FixAllDialog({ fix, message, unlisted, fileLabel, busy, onApply, onClose }: Props) {

  const { rows, input, remove, what } = fix;
  const [values, setValues] = useState(() => rows.map((r) => (r.now === undefined ? fix.suggest : '')));      // never replaces a value unasked
  const [ticked, setTicked] = useState(() => rows.map(() => true));
  const [forAll, setForAll] = useState(fix.suggest);
  const [confirming, setConfirming] = useState(false);
  const read = useMemo(() => values.map((v) => readInput(v, input)), [values, input]);
  const all = readInput(forAll, input);
  const wrong = remove ? 0 : read.filter((r) => r && 'error' in r).length;
  const changes = rows.flatMap((r, i): Change[] => {

    const v = read[i];
    return remove ? (ticked[i] ? [{ file: r.file, place: r.place }] : []) : v && 'value' in v ? [{ file: r.file, place: r.place, value: v.value }] : [];

  });

  const title = remove ? `Remove “${what}”` : `Set “${what}”`;
  const whereOf = (r: FixRow) => (fileLabel ? `${fileLabel(r.file!)}, ${r.name}` : r.name);
  const files = [...new Set(changes.map((c) => c.file ?? ''))];

  if (confirming && fileLabel) {

    return (
      <Modal wide title={title} onClose={onClose}>
        <div className="tool-body fix-all">
          <p>{files.length === 1 ? 'This file is' : `These ${files.length} files are`} changed and saved in your folder straight away. You can put {files.length === 1 ? 'it' : 'them'} back afterwards.</p>
          <div className="fix-table">
            <table>
              <thead><tr><th>File</th><th>Changes</th></tr></thead>
              <tbody>{files.map((f) => <tr key={f}><th scope="row" title={f}>{fileLabel(f)}</th><td>{count(changes.filter((c) => c.file === f).length, 'place')}</td></tr>)}</tbody>
            </table>
          </div>
          <div className="actions">
            <button disabled={!!busy} onClick={() => setConfirming(false)}><ArrowLeft size={14} /> Back</button>
            <button className="primary" disabled={!!busy} onClick={() => onApply(changes)}><Save size={14} /> {busy || `Change and save ${count(files.length, 'file')}`}</button>
          </div>
        </div>
      </Modal>
    );

  }

  return (
    <Modal wide title={title} onClose={onClose}>
      <div className="tool-body fix-all">
        <p>{message}: {count(rows.length, 'place')}. {remove ? 'Untick the ones to leave as they are.' : 'Rows without a new value stay as they are.'}{unlisted && ' There are more errors than are listed, so do this again afterwards.'}</p>
        {!remove && (
          <div className="fix-for-all">
            <ValueInput input={input} label={`${what} for all`} value={forAll} bad={all && 'error' in all ? all.error : undefined} onChange={setForAll} />
            <button disabled={!all || 'error' in all} onClick={() => setValues(rows.map(() => forAll))}>Use for all</button>
          </div>
        )}
        <div className="fix-table">
          <table>
            <thead><tr>{remove && <th><input type="checkbox" aria-label="Remove all" checked={ticked.every(Boolean)} onChange={(e) => setTicked(rows.map(() => e.target.checked))} /></th>}{fileLabel && <th>File</th>}<th>Where</th><th>Now</th>{!remove && <th>New value</th>}</tr></thead>
            <tbody>
              {rows.map((r, i) => {

                const v = read[i];
                return (
                  <tr key={`${r.file ?? ''} ${r.place}`}>
                    {remove && <td><input type="checkbox" aria-label={`Remove from ${whereOf(r)}`} checked={ticked[i]} onChange={(e) => setTicked(ticked.map((x, j) => (j === i ? e.target.checked : x)))} /></td>}
                    {fileLabel && <td title={r.file}>{fileLabel(r.file!)}</td>}
                    <th scope="row">{r.name}</th>
                    <td><code>{short(r.now)}</code></td>
                    {!remove && <td><ValueInput input={input} label={`${what} for ${whereOf(r)}`} value={values[i]} bad={v && 'error' in v ? v.error : undefined} onChange={(x) => setValues(values.map((y, j) => (j === i ? x : y)))} /></td>}
                  </tr>
                );

              })}
            </tbody>
          </table>
        </div>
        <div className="actions">
          {wrong > 0 && <span className="err-text" role="status">{count(wrong, 'value')} cannot be used. Point at it to see why.</span>}
          <button onClick={onClose}>Cancel</button>
          <button className="primary" disabled={!changes.length || wrong > 0} onClick={() => (fileLabel ? setConfirming(true) : onApply(changes))}>
            {fileLabel ? <>Next: see the {count(files.length, 'file')} <ArrowRight size={14} /></> : `${remove ? 'Remove from' : 'Set'} ${count(changes.length, 'place')}`}
          </button>
        </div>
      </div>
    </Modal>
  );

}
