// ----------------------------------------------------------------------------------
//  Name:    use-candidates.ts
//  Author:  Mark Casey
//
//  Purpose: The Candidates page: reads the change requests, checks those that are not complete
//           against the schema of their version, and remembers the ticks.
//
//  Exported API:
//   • Candidates                   → type
//   • CandidatesView               → interface
//   • useCandidates()              → Candidates
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useCallback, useEffect, useRef, useState } from 'react';
import { checkCandidate, readSchemaSet } from '../lib/candidate-check';
import { byHand, checked, loadMarks, markKey, reviewText, saveMarks, toCheck, type Marks } from '../lib/candidate-marks';
import { readCandidates, type Candidate, type CandidateGroup } from '../lib/candidates';
import { joinPath, type Places } from '../lib/places';
import type { Messages } from './use-messages';
import type { RegistryState } from './use-registry';

// ── Types ──────────────────────────────────────────────────
export type Candidates = ReturnType<typeof useCandidates>;

// What is on screen, kept while another page is shown.
export interface CandidatesView {
  filter: string;
  show:   'all' | 'todo' | 'done';
  open:   string[];                // the requests that are opened, by key
  closed: string[];                // the groups that are closed, by folder
}

interface Read {
  groups:   CandidateGroup[] | null;             // null = there is no such folder
  marks:    Marks;
  files:    Record<string, string>;              // the schema of each version that was read
  problems: Record<string, string>;              // why a version could not be checked
}

// ── Hook ───────────────────────────────────────────────────
export function useCandidates({ active, registry, places, messages: { attempt } }: { active: boolean; registry: RegistryState; places: Places; messages: Messages }) {

  const { ws, ready, file } = registry;
  const base = file?.root ?? '', known = file !== undefined;        // known: it is clear where the repository starts
  const folder = joinPath(base, places.candidates), released = joinPath(base, places.released);
  const place = ws ? [ws.name, folder, released].join('|') : '';
  const [read, setRead] = useState<Read | null>(null);              // null until it is read
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState('');                         // of the last full review
  const [view, setView] = useState<CandidatesView>({ filter: '', show: 'all', open: [], closed: ['closed'] });
  const turn = useRef(0);

  const review = useCallback(async (full: boolean) => {

    if (!ws || !ready || !known) {

      return;

    }

    const mine = ++turn.current;
    setBusy(true); setReport('');

    await attempt(async () => {

      const groups = await readCandidates(ws, folder), before = loadMarks(place);
      const marks = { ...before }, files: Read['files'] = {}, problems: Read['problems'] = {}, ids = new Map<string, string>();

      await Promise.all((groups ?? []).filter((g) => g.kind === 'version').map(async (g) => {

        const todo = g.items.filter((c) => toCheck(before[markKey(c)], full));

        // A version of which everything is complete is not even read.
        if (!todo.length) {

          return;

        }

        const set = await readSchemaSet(ws, released, g.folder);

        if ('problem' in set) {

          problems[g.folder] = set.problem; return;

        }

        files[g.folder] = set.file;

        for (const c of todo) {

          ids.set(markKey(c), c.id);
          marks[markKey(c)] = checked(before[markKey(c)], checkCandidate(c, set.with), Date.now());

        }

      }));

      // Another review was started in the meantime, e.g. for another folder.
      if (mine === turn.current) {

        saveMarks(place, marks);
        setRead({ groups, marks, files, problems });
        setReport(full ? reviewText(ids, before, marks) : '');

      }

    }, 'The change candidates could not be read');

    if (mine === turn.current) {

      setBusy(false);

    }

  }, [ws, ready, known, folder, released, place, attempt]);

  useEffect(() => {

    if (active) {

      review(false);

    }

  }, [active, review]);

  const setDone = (c: Candidate, done: boolean) => {

    if (read) {

      const key = markKey(c), marks = { ...read.marks, [key]: byHand(read.marks[key], done, Date.now()) };
      saveMarks(place, marks); setRead({ ...read, marks });

    }

  };

  return {
    folder, busy, report, view,
    groups:   read ? read.groups : undefined,
    marks:    read?.marks ?? {},
    problems: read?.problems ?? {},
    change:   (to: Partial<CandidatesView>) => setView((v) => ({ ...v, ...to })),
    fullReview: () => review(true),
    setDone,
  };

}
