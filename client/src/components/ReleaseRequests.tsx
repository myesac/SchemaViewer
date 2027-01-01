// ----------------------------------------------------------------------------------
//  Name:    ReleaseRequests.tsx
//  Author:  Mark Casey
//
//  Purpose: In the Promote window: the change requests for the version that are not in the schema.
//           It only warns; the release can go on.
//
//  Exported API:
//   • ReleaseRequests()            → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { AlertTriangle, CircleCheck } from 'lucide-react';
import type { ReleaseRequests as Requests } from '../hooks/use-release-requests';
import { count } from '../lib/text';

// ── Component ──────────────────────────────────────────────
export function ReleaseRequests({ of: { items, left }, version }: { of: Requests; version: string }) {

  if (!left.length) {

    return <span className="ok"><CircleCheck size={14} /> {items.length === 1 ? `The change request for ${version} is in it` : `All ${items.length} change requests for ${version} are in it`}</span>;

  }

  return (
    <>
      <span className="warn"><AlertTriangle size={14} /> {left.length} of {count(items.length, 'change request')} for {version} {left.length === 1 ? 'is' : 'are'} not in this schema yet</span>
      <ul className="promote-left">
        {left.map(({ c, partly }) => <li key={c.id}><code>{c.id}</code> {c.title.replace(/[`*]/g, '')}{partly && ' (only in part)'}{c.status && <span className="hint" title={c.status}> · {c.status.split(/[(.;,]/)[0].trim()}</span>}</li>)}
      </ul>
    </>
  );

}
