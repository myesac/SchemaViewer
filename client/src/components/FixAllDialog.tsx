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
import { applyFixes, readInput, type Fix, type FixInput } from '../lib/fix-all';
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
//
// @param unlisted - there are more errors than are listed, so there can be more places
//
export function FixAllDialog({ fix, message, text, unlisted, onApply, onClose }: { fix: Fix; message: string; text: string; unlisted: boolean; onApply(text: string, places: number): void; onClose(): void }) {

  const { rows, input, remove, what } = fix;
  const [values, setValues] = useState(() => rows.map((r) => (r.now === undefined ? fix.suggest : '')));      // never replaces a value unasked
  const [ticked, setTicked] = useState(() => rows.map(() => true));
  const [forAll, setForAll] = useState(fix.suggest);
  const read = useMemo(() => values.map((v) => readInput(v, input)), [values, input]);
  const all = readInput(forAll, input);
  const wrong = remove ? 0 : read.filter((r) => r && 'error' in r).length;
  const changes = rows.flatMap((r, i) => {

    const v = read[i];
    return remove ? (ticked[i] ? [{ place: r.place }] : []) : v && 'value' in v ? [{ place: r.place, value: v.value }] : [];

  });

  return (
    <Modal wide title={remove ? `Remove “${what}”` : `Set “${what}”`} onClose={onClose}>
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
            <thead><tr>{remove && <th><input type="checkbox" aria-label="Remove all" checked={ticked.every(Boolean)} onChange={(e) => setTicked(rows.map(() => e.target.checked))} /></th>}<th>Where</th><th>Now</th>{!remove && <th>New value</th>}</tr></thead>
            <tbody>
              {rows.map((r, i) => {

                const v = read[i];
                return (
                  <tr key={r.place}>
                    {remove && <td><input type="checkbox" aria-label={`Remove from ${r.name}`} checked={ticked[i]} onChange={(e) => setTicked(ticked.map((x, j) => (j === i ? e.target.checked : x)))} /></td>}
                    <th scope="row">{r.name}</th>
                    <td><code>{short(r.now)}</code></td>
                    {!remove && <td><ValueInput input={input} label={`${what} for ${r.name}`} value={values[i]} bad={v && 'error' in v ? v.error : undefined} onChange={(x) => setValues(values.map((y, j) => (j === i ? x : y)))} /></td>}
                  </tr>
                );

              })}
            </tbody>
          </table>
        </div>
        <div className="actions">
          {wrong > 0 && <span className="err-text" role="status">{count(wrong, 'value')} cannot be used. Point at it to see why.</span>}
          <button onClick={onClose}>Cancel</button>
          <button className="primary" disabled={!changes.length || wrong > 0} onClick={() => onApply(applyFixes(text, changes), changes.length)}>{remove ? 'Remove from' : 'Set'} {count(changes.length, 'place')}</button>
        </div>
      </div>
    </Modal>
  );

}
