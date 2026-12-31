// ----------------------------------------------------------------------------------
//  Name:    ChangeParts.tsx
//  Author:  Mark Casey
//
//  Purpose: What changed between two results: how many errors are new, still there or fixed, and which.
//
//  Exported API:
//   • ChangeParts()                → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { groupRows, type Changes, type ResultRow } from '../lib/compare-results';
import { Names } from './Names';

interface Props {
  parts:   Changes;
  namesOf(rows: ResultRow[]): { name: string; row: ResultRow }[];
  onPick?(row: ResultRow): void;                // not for what is fixed, as there is nothing to see
  closed?: boolean;                             // starts with only the numbers
}

const PARTS = [['fresh', 'New'], ['same', 'Still there'], ['fixed', 'Fixed']] as const;

// ── Component ──────────────────────────────────────────────
export function ChangeParts({ parts, namesOf, onPick, closed }: Props) {

  return (
    <>
      <div className="reg-facts">{PARTS.map(([k, label]) => <div key={k} className={`compare-${k}`}><strong>{parts[k].length.toLocaleString()}</strong><span>{label}</span></div>)}</div>
      <div className="compare-parts">
        {PARTS.filter(([k]) => parts[k].length > 0).map(([k, label], i) => (
          <details key={k} open={closed ? k === 'fresh' : i === 0}>
            <summary>{label} ({parts[k].length.toLocaleString()})</summary>
            <ul className="causes">
              {groupRows(parts[k]).map((g) => {

                const names = namesOf(g.rows);
                return (
                  <li key={g.key}><div><strong>{g.message}</strong>{g.where && <code>{g.where}</code>}
                    <div><Names names={names.map((n) => n.name)} onPick={k === 'fixed' || !onPick ? undefined : (_, n) => onPick(names[n].row)} /></div></div></li>
                );

              })}
            </ul>
          </details>
        ))}
        {PARTS.every(([k]) => !parts[k].length) && <p>Neither result has errors.</p>}
      </div>
    </>
  );

}
