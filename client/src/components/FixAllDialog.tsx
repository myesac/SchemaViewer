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
import { ArrowLeft, ArrowRight, ClipboardPaste, Save } from 'lucide-react';
import { readInput, type Change, type Fix, type FixInput, type FixRow } from '../lib/fix-all';
import { readPaste, type Pasted } from '../lib/fix-paste';
import { count } from '../lib/text';
import { Modal } from './Dialogs';
import { Names } from './Names';

// ── Helpers ────────────────────────────────────────────────
const HINTS: Record<FixInput['kind'], string> = { choice: '', number: 'number', text: 'text', json: 'JSON or text' };

const ROWS_AT_ONCE = 500;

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

// Values copied from a spreadsheet. They fill the table and are not used until that is confirmed.
function PasteBox({ fix, onValues }: { fix: Fix; onValues(v: Pasted['values'], before: Pasted['values']): void }) {

  const [text, setText] = useState('');
  const [said, setSaid] = useState<Pasted | string>('');

  const before = typeof said === 'string' ? new Map<number, string>() : said.values;

  const use = (t: string) => {

    setText(t);

    if (!t.trim()) {

      onValues(new Map(), before); setSaid(''); return;

    }

    try {

      const p = readPaste(t, fix);
      onValues(p.values, before); setSaid(p);

    } catch (e) {

      onValues(new Map(), before); setSaid((e as Error).message);

    }

  };

  const left = typeof said === 'string' ? [] : [['Not in the table', said.unknown], ['Two different values, so not used', said.twice], ['Not a value the schema allows', said.unfit]] as const;
  return (
    <div className="fix-paste">
      <label>Copy two columns in Excel, the airline code and the new value, and paste them here
        <textarea autoFocus rows={3} spellCheck={false} placeholder={`AAL\t${fix.what}`} value={text} onChange={(e) => use(e.target.value)} />
      </label>
      <div role="status">
        {typeof said === 'string' ? said && <span className="err-text">{said}</span> : <>Filled in {said.values.size} of {count(fix.rows.length, 'row')}.</>}
        {left.map(([label, codes]) => codes.length > 0 && <div key={label} className="err-text">{label}: <Names names={[...codes]} /></div>)}
      </div>
    </div>
  );

}

// ── Component ──────────────────────────────────────────────
interface Props {
  fix:       Fix;
  message:   string;
  fileLabel?(path: string): string;            // set when the places are in several files, which are then saved
  busy?:     string;
  onApply(changes: Change[]): void;
  onClose(): void;
}

export function FixAllDialog({ fix, message, fileLabel, busy, onApply, onClose }: Props) {

  const { rows, input, remove, what } = fix;
  const [values, setValues] = useState(() => rows.map((r) => (r.now === undefined ? fix.suggest : '')));      // never replaces a value unasked
  const [ticked, setTicked] = useState(() => rows.map(() => true));
  const [forAll, setForAll] = useState(fix.suggest);
  const [pasting, setPasting] = useState(false);
  const canPaste = rows.some((r) => r.codes.length);
  const [confirming, setConfirming] = useState(false);
  const [shown, setShown] = useState(ROWS_AT_ONCE);          // more rows would make the page slow
  const read = useMemo(() => values.map((v) => readInput(v, input)), [values, input]);
  const all = readInput(forAll, input);
  const wrong = remove ? 0 : read.filter((r) => r && 'error' in r).length;
  const changes = rows.flatMap((r, i): Change[] => {

    const v = read[i];
    return remove ? (ticked[i] ? [{ file: r.file, place: r.place }] : []) : v && 'value' in v ? [{ file: r.file, place: r.place, value: v.value }] : [];

  });

  const title = remove ? `Remove “${what}”` : `Set “${what}”`;
  const whereOf = (r: FixRow) => (fileLabel ? `${fileLabel(r.file!)}, ${r.name}` : r.name);
  const perFile = new Map<string, number>();
  changes.forEach((c) => perFile.set(c.file ?? '', (perFile.get(c.file ?? '') ?? 0) + 1));
  const files = [...perFile.keys()];

  if (confirming && fileLabel) {

    return (
      <Modal wide title={title} onClose={onClose}>
        <div className="tool-body fix-all">
          <p>{files.length === 1 ? 'This file is' : `These ${files.length} files are`} changed and saved in your folder straight away. You can put {files.length === 1 ? 'it' : 'them'} back afterwards.</p>
          <div className="fix-table">
            <table>
              <thead><tr><th>File</th><th>Changes</th></tr></thead>
              <tbody>{files.map((f) => <tr key={f}><th scope="row" title={f}>{fileLabel(f)}</th><td>{count(perFile.get(f)!, 'place')}</td></tr>)}</tbody>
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
        <p>{message}: {count(rows.length, 'place')}. {remove ? 'Untick the ones to leave as they are.' : 'Rows without a new value stay as they are.'}{rows.length > shown && ` The table shows the first ${shown.toLocaleString()}, but ${remove ? 'the tick box at the top is' : canPaste ? '“Use for all” and “Paste from Excel” are' : '“Use for all” is'} for all ${rows.length.toLocaleString()}.`}</p>
        {!remove && (
          <div className="fix-for-all">
            <ValueInput input={input} label={`${what} for all`} value={forAll} bad={all && 'error' in all ? all.error : undefined} onChange={setForAll} />
            <button disabled={!all || 'error' in all} onClick={() => setValues(rows.map(() => forAll))}>Use for all</button>
            {canPaste && <button aria-expanded={pasting} onClick={() => setPasting(!pasting)}><ClipboardPaste size={14} /> Paste from Excel…</button>}
          </div>
        )}
        {pasting && <PasteBox fix={fix} onValues={(v, before) => setValues((now) => now.map((x, i) => v.get(i) ?? (before.get(i) === x ? '' : x)))} />}
        <div className="fix-table">
          <table>
            <thead><tr>{remove && <th><input type="checkbox" aria-label="Remove all" checked={ticked.every(Boolean)} onChange={(e) => setTicked(rows.map(() => e.target.checked))} /></th>}{fileLabel && <th>File</th>}<th>Where</th><th>Now</th>{!remove && <th>New value</th>}</tr></thead>
            <tbody>
              {rows.map((r, i) => {

                const v = read[i];

                // A value that cannot be used is always shown, as it has to be corrected.
                if (i >= shown && !(!remove && v && 'error' in v)) {

                  return null;

                }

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
          {rows.length > shown && <button className="ghost" onClick={() => setShown(shown + ROWS_AT_ONCE)}>Show {Math.min(ROWS_AT_ONCE, rows.length - shown)} more</button>}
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
