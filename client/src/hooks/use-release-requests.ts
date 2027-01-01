// ----------------------------------------------------------------------------------
//  Name:    use-release-requests.ts
//  Author:  Mark Casey
//
//  Purpose: The change requests for the version that is about to be released, and which of them are
//           not in the schema or not approved.
//
//  Exported API:
//   • ReleaseRequests              → interface
//   • useReleaseRequests()         → ReleaseRequests | null
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useMemo, useState } from 'react';
import { notIn } from '../lib/candidate-check';
import { approvalGap } from '../lib/candidate-files';
import { INDEX_FILE } from '../lib/candidate-index';
import { markKey, readTicks, type Marks } from '../lib/candidate-marks';
import { readCandidates, type Candidate, type CandidateGroup } from '../lib/candidates';
import { TICKS_FILE } from '../lib/config';
import { joinPath } from '../lib/places';
import type { Workspace } from '../lib/workspace';

// ── Types ──────────────────────────────────────────────────
export interface ReleaseRequests {
  items: Candidate[];                                 // all requests for the version
  left:  { c: Candidate; partly: boolean }[];         // those that are not in the schema
  open:  { c: Candidate; why: string }[];             // those that are not approved
}

// ── Hook ───────────────────────────────────────────────────
//
// @param folder - the change candidates folder, in the root folder
// @returns null when there are no requests for the version
//
export function useReleaseRequests(ws: Workspace | null, folder: string, version: string, schema: unknown): ReleaseRequests | null {

  const [read, setRead] = useState<{ groups: CandidateGroup[]; marks: Marks; index: string } | null>(null);

  useEffect(() => {

    let live = true;
    setRead(null);

    if (ws) {

      const index = joinPath(folder, INDEX_FILE);
      // Without readable ticks, only what the schema itself says counts.
      Promise.all([readCandidates(ws, folder), readTicks(ws, joinPath(folder, TICKS_FILE)).catch(() => null), ws.has(index).then((yes) => (yes ? ws.read(index) : ''))])
        .then(([groups, marks, text]) => live && setRead({ groups: groups ?? [], marks: marks ?? {}, index: text }), () => undefined);

    }

    return () => {

      live = false;

    };

  }, [ws, folder]);

  return useMemo(() => {

    const items = read?.groups.find((g) => g.kind === 'version' && g.folder === version)?.items;
    return items ? { items, open: items.map((c) => ({ c, why: approvalGap(c, read!.index) })).filter((x) => x.why), left: notIn(items, schema, (c) => {

      const mark = read!.marks[markKey(c)];
      return mark?.by ? mark.done : undefined;

    }) } : null;

  }, [read, version, schema]);

}
