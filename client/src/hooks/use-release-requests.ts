// ----------------------------------------------------------------------------------
//  Name:    use-release-requests.ts
//  Author:  Mark Casey
//
//  Purpose: The change requests for the version that is about to be released, and which of them are
//           not in the schema or not approved. Also whether there is an impact report about this schema.
//
//  Exported API:
//   • ReleaseRequests, LastReport  → interfaces
//   • useReleaseRequests()         → ReleaseRequests | null
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useMemo, useState } from 'react';
import { findSchema, notIn } from '../lib/candidate-check';
import { approvalGap } from '../lib/candidate-files';
import { INDEX_FILE } from '../lib/candidate-index';
import { markKey, readTicks, type Marks } from '../lib/candidate-marks';
import { readCandidates, type Candidate, type CandidateGroup } from '../lib/candidates';
import { TICKS_FILE } from '../lib/config';
import { printOf } from '../lib/fingerprint';
import { readReport, reportNames } from '../lib/impact-compare';
import { joinPath } from '../lib/places';
import type { Workspace } from '../lib/workspace';

// ── Types ──────────────────────────────────────────────────
export interface ReleaseRequests {
  items: Candidate[];                                 // all requests for the version
  left:  { c: Candidate; partly: boolean }[];         // those that are not in the schema
  open:  { c: Candidate; why: string }[];             // those that are not approved
  report?: LastReport | null;                         // null = there is none; undefined = not read yet
  draft:  boolean;                                    // the schema is where the Candidates page can find it
}

// The impact report of the version: the one about this schema, else the newest.
export interface LastReport {
  name:   string;
  date:   string;                                     // '' = it was not made by the app
  about:  boolean;                                    // it was made with the schema as it is now
}

// ── Hook ───────────────────────────────────────────────────
//
// @param folder   - the change candidates folder, in the root folder
// @param released - the folder with the released schemas
// @returns null when there are no requests for the version
//
export function useReleaseRequests(ws: Workspace | null, folder: string, released: string, version: string, schema: unknown): ReleaseRequests | null {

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

  const [report, setReport] = useState<LastReport | null>();
  const [draft, setDraft] = useState(true);

  useEffect(() => {

    let live = true;
    setReport(undefined);

    const look = async (from: Workspace) => {

      const dir = joinPath(folder, version), now = await printOf(JSON.stringify(schema) ?? ''), found: LastReport[] = [];

      for (const name of reportNames(await from.list(dir))) {

        const made = readReport(await from.read(joinPath(dir, name)).catch(() => ''));
        found.push({ name, date: made?.date ?? '', about: made?.print === now });

      }

      const there = await findSchema(from, released, folder, version);

      if (live) {

        setReport(found.find((r) => r.about) ?? found[0] ?? null); setDraft(!!there);

      }

    };

    if (ws) {

      look(ws).catch(() => undefined);

    }

    return () => {

      live = false;

    };

  }, [ws, folder, released, version, schema]);

  return useMemo(() => {

    const items = read?.groups.find((g) => g.kind === 'version' && g.folder === version)?.items;
    return items ? { items, report, draft, open: items.map((c) => ({ c, why: approvalGap(c, read!.index) })).filter((x) => x.why), left: notIn(items, schema, (c) => {

      const mark = read!.marks[markKey(c)];
      return mark?.by ? mark.done : undefined;

    }) } : null;

  }, [read, version, schema, report, draft]);

}
