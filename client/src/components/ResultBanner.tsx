// ----------------------------------------------------------------------------------
//  Name:    ResultBanner.tsx
//  Author:  Mark Casey
//
//  Purpose: The answer above the panels: does the data match the schema, and what is the
//           most common reason that it does not.
//
//  Exported API:
//   • ResultBanner()               → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { ArrowRight, CircleCheck, CircleX, Info } from 'lucide-react';
import type { ProblemGroup } from '../lib/problem-groups';
import { count } from '../lib/text';
import type { Problem, ValidationResult } from '../lib/validator';
import { verdictOf } from '../lib/verdict';

// ── Types ──────────────────────────────────────────────────
interface Props {
  result:   ValidationResult;
  checking: boolean;                           // the result is not for what is open now
  groups:   ProblemGroup[];
  listName: string | undefined;                // the list whose entries are checked
  onCauses(): void;
  onProblem(p: Problem): void;
}

const ICONS = { ok: CircleCheck, bad: CircleX, none: Info };

// ── Component ──────────────────────────────────────────────
export function ResultBanner({ result, checking, groups, listName, onCauses, onProblem }: Props) {

  const { kind, text, share } = verdictOf(result, listName, checking);
  const Icon = ICONS[kind];
  const first = kind === 'bad' ? groups[0] : undefined;
  // With more errors than are listed there can be more causes too.
  const more = result.dataErrors > result.dataProblems.length ? 'at least ' : '';

  return (
    <section className={`verdict ${kind}`} aria-label="Result">
      <Icon size={17} />
      <strong>{text}</strong>
      {share !== undefined && <div className="share" aria-hidden="true"><i style={{ width: `${share * 100}%` }} /></div>}
      {first && (
        <>
          <button className="link" onClick={onCauses}>{more}{count(groups.length, 'cause')}</button>
          <button className="small first-cause" title="Go to the first place with this error" onClick={() => onProblem(first.problems[0])}>
            <span>{groups.length > 1 && 'Most common: '}{first.message}{first.where && ` in ${first.where}`}</span> <ArrowRight size={13} />
          </button>
        </>
      )}
    </section>
  );

}
