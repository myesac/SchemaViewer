// ----------------------------------------------------------------------------------
//  Name:    AirlineResults.tsx
//  Author:  Mark Casey
//
//  Purpose: On the Check data files page: the result for each airline, with what is wrong in its data.
//           The airlines without errors are only named.
//
//  Exported API:
//   • AirlineResults()             → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { Fragment, useState } from 'react';
import { ChevronDown, ChevronRight, CircleCheck, CircleX } from 'lucide-react';
import type { AirlineResult } from '../lib/airline-results';
import { count } from '../lib/text';
import { Names } from './Names';

interface Props {
  airlines: AirlineResult[];
  label(path: string): string;         // the name of a file, for people
  onOpen(path: string): void;
}

// ── Constants ──────────────────────────────────────────────
const MAX_ROWS = 10;
const MAX_CAUSES = 8;

// ── Component ──────────────────────────────────────────────
export function AirlineResults({ airlines, label, onOpen }: Props) {

  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const wrong = airlines.filter((a) => a.errors > 0), good = airlines.filter((a) => !a.errors && a.airline);
  const shown = all ? wrong : wrong.slice(0, MAX_ROWS), known = airlines.filter((a) => a.airline).length;

  const result = ({ total, invalid }: AirlineResult) => (!total ? 'Errors outside the airlines' : total === 1 ? 'Does not match' : `${(total - invalid).toLocaleString()} of ${total.toLocaleString()} entries match`);

  return (
    <section className="files-part" aria-labelledby="files-airlines">
      <h2 id="files-airlines">Airlines</h2>
      {!wrong.length ? <p className="done-line"><CircleCheck size={15} /> All {known} airlines match the schema.</p> : (
        <>
          <p className="hint">{known - good.length} of {known} airlines have errors. {good.length > 0 && <>Without errors: <Names names={good.map((a) => a.airline)} /></>}</p>
          <table className="reg-table airline-table">
            <thead><tr><th>Airline</th><th>Result</th><th>Errors</th><th>Most common</th></tr></thead>
            <tbody>
              {shown.map((a) => {

                const on = open === a.airline, [first] = a.causes;
                return (
                  <Fragment key={a.airline}>
                    <tr className={on ? 'open' : ''}>
                      <td><button className="reg-toggle" aria-expanded={on} title={on ? 'Hide the causes' : 'Show the causes'} onClick={() => setOpen(on ? null : a.airline)}>{on ? <ChevronDown size={14} /> : <ChevronRight size={14} />}<strong>{a.airline || 'Not known'}</strong></button></td>
                      <td><span className="files-mark bad"><CircleX size={14} />{result(a)}</span></td>
                      <td>{a.errors.toLocaleString()}</td>
                      <td className="airline-first">{first.message}{first.where && <> <code>{first.where}</code></>}</td>
                    </tr>
                    {on && (
                      <tr className="open"><td colSpan={4}>
                        <ul className="causes">
                          {a.causes.slice(0, MAX_CAUSES).map((c) => <li key={c.key}><CircleX size={14} /><div><strong>{c.message}</strong>{c.where && <code>{c.where}</code>} <span className="hint">· {count(c.errors, 'error')}</span></div></li>)}
                          {a.causes.length > MAX_CAUSES && <li className="hint">and {count(a.causes.length - MAX_CAUSES, 'more cause')}, which are in the export</li>}
                        </ul>
                        <p className="airline-files">In <Names names={a.files.map(label)} onPick={(_, i) => onOpen(a.files[i])} /></p>
                      </td></tr>
                    )}
                  </Fragment>
                );

              })}
            </tbody>
          </table>
          {wrong.length > MAX_ROWS && <p><button className="link" onClick={() => setAll(!all)}>{all ? `Show only the ${MAX_ROWS} with most errors` : `Show all ${wrong.length} airlines with errors`}</button></p>}
        </>
      )}
    </section>
  );

}
