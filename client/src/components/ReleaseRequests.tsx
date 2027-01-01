// ----------------------------------------------------------------------------------
//  Name:    ReleaseRequests.tsx
//  Author:  Mark Casey
//
//  Purpose: In the Promote window: the change requests for the version that are not in the schema,
//           and those that are not approved. It only warns; the release can go on.
//
//  Exported API:
//   • ReleaseRequests()            → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { AlertTriangle, CircleCheck } from 'lucide-react';
import type { ReleaseRequests as Requests } from '../hooks/use-release-requests';
import type { Candidate } from '../lib/candidates';
import { count } from '../lib/text';

// ── Component ──────────────────────────────────────────────
const plain = (c: Candidate) => <><code>{c.id}</code> {c.title.replace(/[`*]/g, '')}</>;

export function ReleaseRequests({ of: { items, left, open }, version }: { of: Requests; version: string }) {

  const all = items.length === 1 ? `The change request for ${version} is` : `All ${items.length} change requests for ${version} are`;
  const some = (n: number) => `${n} of ${count(items.length, 'change request')} for ${version} ${n === 1 ? 'is' : 'are'}`;

  return (
    <>
      {left.length ? (
        <>
          <span className="warn"><AlertTriangle size={14} /> {some(left.length)} not in this schema yet</span>
          <ul className="promote-left">{left.map(({ c, partly }) => <li key={c.id}>{plain(c)}{partly && ' (only in part)'}</li>)}</ul>
        </>
      ) : <span className="ok"><CircleCheck size={14} /> {all} in it</span>}
      {open.length ? (
        <>
          <span className="warn"><AlertTriangle size={14} /> {some(open.length)} not approved</span>
          <ul className="promote-left">{open.map(({ c, why }) => <li key={c.id}>{plain(c)} <span className="hint" title={c.status}>· {why}</span></li>)}</ul>
          <p className="hint">On the Candidates page, record the decision or move {open.length === 1 ? 'it' : 'them'} to another version.</p>
        </>
      ) : <span className="ok"><CircleCheck size={14} /> {all} approved</span>}
    </>
  );

}
