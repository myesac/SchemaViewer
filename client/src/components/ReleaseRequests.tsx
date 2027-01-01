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
import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CircleCheck } from 'lucide-react';
import { notIn } from '../lib/candidate-check';
import { markKey, readTicks, type Marks } from '../lib/candidate-marks';
import { readCandidates, type CandidateGroup } from '../lib/candidates';
import { TICKS_FILE } from '../lib/config';
import { joinPath } from '../lib/places';
import { count } from '../lib/text';
import type { Workspace } from '../lib/workspace';

// ── Component ──────────────────────────────────────────────
//
// @param folder - the change candidates folder, in the root folder
//
export function ReleaseRequests({ ws, folder, version, schema }: { ws: Workspace; folder: string; version: string; schema: unknown }) {

  const [read, setRead] = useState<{ groups: CandidateGroup[]; marks: Marks } | null>(null);

  useEffect(() => {

    let live = true;
    // Without readable ticks, only what the schema itself says counts.
    Promise.all([readCandidates(ws, folder), readTicks(ws, joinPath(folder, TICKS_FILE)).catch(() => null)])
      .then(([groups, marks]) => live && setRead({ groups: groups ?? [], marks: marks ?? {} }), () => undefined);

    return () => {

      live = false;

    };

  }, [ws, folder]);

  const items = read?.groups.find((g) => g.kind === 'version' && g.folder === version)?.items;
  const left = useMemo(() => (items ? notIn(items, schema, (c) => {

    const mark = read!.marks[markKey(c)];
    return mark?.by ? mark.done : undefined;

  }) : []), [items, schema, read]);

  if (!items) {

    return null;

  }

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
