// ----------------------------------------------------------------------------------
//  Name:    decisions.ts
//  Author:  Mark Casey
//
//  Purpose: The rules for the decision on a change request: what can be decided, what has to be
//           explained, and where the request goes.
//
//  Exported API:
//   • outcomesFor()                → Outcome[]
//   • reasonFor()                  → { label, needed }
//   • Folders, goesTo()            → interface, string
//   • Entry                        → interface
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { OUTCOMES, type Decision, type Outcome } from './candidate-text';
import type { Candidate } from './candidates';

// ── Types ──────────────────────────────────────────────────
export interface Folders { open: string; closed: string }          // the one without a version, and the closed ones

// One of several decisions that are saved together.
export interface Entry { c: Candidate; decision: Decision; to: string }

// ── Constants ──────────────────────────────────────────────
const REASONS: Record<Outcome, { label: string; needed: boolean }> = {
  'Approved':              { label: 'Reason or remark (optional)', needed: false },
  'Approved with changes': { label: 'The changes', needed: true },
  'Deferred':              { label: 'Why not now', needed: true },
  'Rejected':              { label: 'Why not', needed: true },
  'Answered':              { label: 'The answer', needed: true },
};

// What is in a released schema can only be decided in hindsight.
const AFTERWARDS: Outcome[] = ['Approved', 'Approved with changes', 'Answered'];

// ── Rules ──────────────────────────────────────────────────
export const outcomesFor = (released: boolean): readonly Outcome[] => (released ? AFTERWARDS : OUTCOMES);

export const reasonFor = (outcome: Outcome) => REASONS[outcome];

//
// The folder a request goes to after a decision. A release has only approved requests, so the others
// leave it, unless it is released already.
//
export function goesTo(c: Pick<Candidate, 'folder'>, outcome: Outcome, released: boolean, { open, closed }: Folders): string {

  return released ? c.folder : outcome === 'Deferred' ? open : outcome === 'Rejected' || outcome === 'Answered' ? closed : c.folder;

}
