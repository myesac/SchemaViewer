// ----------------------------------------------------------------------------------
//  Name:    use-candidates.ts
//  Author:  Mark Casey
//
//  Purpose: The Candidates page: reads the change requests, checks those that are not complete
//           against the schema of their version, and keeps the ticks in the file the team shares.
//           It also saves the status and the version of requests, after the user confirmed that.
//
//  Exported API:
//   • Candidates                   → type
//   • CandidatesView               → interface
//   • useCandidates()              → Candidates
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { checkCandidate, findSchema, readCheckWith, type CheckWith, type Finding, type SchemaFile } from '../lib/candidate-check';
import { INDEX_FILE, planLanded, planMove, saveLanded, saveMove, targetsFor, type MovePlan } from '../lib/candidate-files';
import { browserMarks, byHand, changeTicks, checked, forgetBrowserMarks, markKey, readTicks, reviewText, toCheck, type Mark, type Marks } from '../lib/candidate-marks';
import { readCandidates, type Candidate, type CandidateGroup } from '../lib/candidates';
import { DRAFT_FOLDER, TICKS_FILE } from '../lib/config';
import { GitRepo, loadGitSettings } from '../lib/git/git';
import { joinPath, type Places } from '../lib/places';
import { isVersion, today } from '../lib/registry';
import { count } from '../lib/text';
import type { Workspace } from '../lib/workspace';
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
  findings: Record<string, Finding>;             // of the requests that were checked just now
  schemas:  Record<string, SchemaFile>;          // the schema of each version that has one
  released: string[];                            // all versions that are released
  problems: Record<string, string>;              // why a version could not be checked
  blocked:  string;                              // why the ticks cannot be saved; '' = they can
  index:    string;                              // the text of the index; '' = there is none
}

interface Changed { paths: string[]; notes: string[] }

// ── Constants ──────────────────────────────────────────────
const NOTHING: Changed = { paths: [], notes: [] };
const unique = (list: string[]) => [...new Set(list)];

// ── Hook ───────────────────────────────────────────────────
export function useCandidates({ active, registry, places, messages: { attempt } }: { active: boolean; registry: RegistryState; places: Places; messages: Messages }) {

  const { ws, ready, file } = registry;
  const base = file?.root ?? '', known = file !== undefined;        // known: it is clear where the repository starts
  const folder = joinPath(base, places.candidates), released = joinPath(base, places.released), ticks = joinPath(folder, TICKS_FILE);
  const place = ws ? [ws.name, folder, released].join('|') : '';
  const [read, setRead] = useState<Read | null>(null);              // null until it is read
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState('');                         // of the last full review
  const [changed, setChanged] = useState<Changed>(NOTHING);         // the files that are not on GitHub yet
  const [view, setView] = useState<CandidatesView>({ filter: '', show: 'all', open: [], closed: ['closed'] });
  const turn = useRef(0);
  const sets = useRef(new Map<string, Promise<CheckWith>>());       // the schemas that were read, by version

  const note = useCallback((paths: string[], text: string) => setChanged((c) => ({ paths: unique([...c.paths, ...paths]), notes: unique([...c.notes, text]) })), []);

  const withSchema = useCallback((from: Workspace, version: string, schema: SchemaFile) => {

    const have = sets.current.get(version) ?? readCheckWith(from, released, version, schema);
    sets.current.set(version, have);
    return have;

  }, [released]);

  const review = useCallback(async (full: boolean) => {

    if (!ws || !ready || !known) {

      return;

    }

    const mine = ++turn.current;
    setBusy(true); setReport(''); sets.current = new Map();

    await attempt(async () => {

      const groups = await readCandidates(ws, folder), index = joinPath(folder, INDEX_FILE);
      const schemas: Read['schemas'] = {}, problems: Read['problems'] = {}, findings: Read['findings'] = {}, ids = new Map<string, string>(), drafts = new Set<string>();
      let before: Marks = {}, blocked = '';

      try {

        before = await readTicks(ws, ticks) ?? browserMarks(place);

      } catch (e) {

        blocked = (e as Error).message;

      }

      await Promise.all((groups ?? []).filter((g) => g.kind === 'version').map(async (g) => {

        const schema = await findSchema(ws, released, folder, g.folder), todo = g.items.filter((c) => toCheck(before[markKey(c)], full));

        if (schema) {

          schemas[g.folder] = schema;

        } else if (todo.length) {

          problems[g.folder] = `There is no schema ${g.folder} in “${released || ws.name}” yet, and no draft in “${joinPath(folder, g.folder, DRAFT_FOLDER)}”, so these cannot be checked.`;

        }

        // The schema of a version of which everything is complete is not even read.
        if (!schema || !todo.length) {

          return;

        }

        try {

          const check = await withSchema(ws, g.folder, schema);

          for (const c of todo) {

            const key = markKey(c);
            ids.set(key, c.id); findings[key] = checkCandidate(c, check);

            if (schema.draft) {

              drafts.add(key);

            }

          }

        } catch (e) {

          problems[g.folder] = (e as Error).message;

        }

      }));

      // What was found, beside what others have saved in the meantime.
      const add = (now: Marks | null) => ({ ...now ?? browserMarks(place), ...Object.fromEntries([...ids.keys()].map((k) => [k, checked((now ?? before)[k], findings[k], drafts.has(k))])) });
      let marks = before, written = false;

      // Another review was started in the meantime, e.g. for another folder.
      if (mine !== turn.current) {

        return;

      }

      if (!blocked && groups?.length) {

        try {

          ({ marks, written } = await changeTicks(ws, ticks, add));
          forgetBrowserMarks(place);

        } catch (e) {

          blocked = (e as Error).message;

        }

      }

      if (blocked) {

        marks = Object.fromEntries(Object.entries(add(before)).flatMap(([k, m]) => (m ? [[k, m]] : [])));

      }

      const versions = (await (await ws.folder(released))?.topFolders() ?? []).filter(isVersion);
      setRead({ groups, marks, findings, schemas, problems, blocked, released: versions, index: await ws.has(index) ? await ws.read(index) : '' });
      setReport(full ? reviewText(ids, before, marks, findings) : '');

      // Ticks that were saved before, but never sent, are offered too. Without git there is nothing to send.
      const repo = new GitRepo(ws.root);

      if (written || (await ws.has(ticks) && await repo.isRepo().then((yes) => (yes ? repo.changes([ticks]) : [])).then((c) => c.length > 0, () => false))) {

        note([ticks], 'ticks');

      }

    }, 'The change candidates could not be read');

    if (mine === turn.current) {

      setBusy(false);

    }

  }, [ws, ready, known, folder, released, ticks, place, attempt, withSchema, note]);

  useEffect(() => {

    if (active) {

      review(false);

    }

  }, [active, review]);

  // Another folder has other files.
  useEffect(() => setChanged(NOTHING), [place]);

  // What the schema says about a request that was not checked just now, as it is complete.
  const look = async (c: Candidate) => {

    const schema = read?.schemas[c.folder], key = markKey(c);

    if (!ws || !schema || read.findings[key]) {

      return read?.findings[key];

    }

    const finding = checkCandidate(c, await withSchema(ws, c.folder, schema));
    setRead((r) => r && { ...r, findings: { ...r.findings, [key]: finding } });
    return finding;

  };

  const setDone = async (c: Candidate, done: boolean) => {

    if (!ws || !read) {

      return;

    }

    const key = markKey(c), old = read.marks[key], draft = !!read.schemas[c.folder]?.draft;
    const show = (mark: Mark | undefined) => setRead((r) => r && { ...r, marks: Object.fromEntries([...Object.entries(r.marks).filter(([k]) => k !== key), ...(mark ? [[key, mark] as const] : [])]) });
    const name = loadGitSettings().name;
    show(byHand(done, name, today(), read.findings[key], draft));          // the box follows the click at once

    const saved = await attempt(async () => {

      const finding = await look(c).catch(() => undefined);
      const { marks, written } = await changeTicks(ws, ticks, (now) => ({ ...now, [key]: byHand(done, name, today(), finding, draft) }));
      show(marks[key]);

      if (written) {

        note([ticks], 'ticks');

      }

    }, 'The tick could not be saved');

    if (!saved) {

      show(old);

    }

  };

  // The requests in a released schema whose files do not say so yet.
  const toLand = useMemo(() => {

    const done = (read?.groups ?? []).filter((g) => read!.schemas[g.folder]?.draft === false).flatMap((g) => g.items).filter((c) => read!.marks[markKey(c)]?.done);
    return planLanded(done, read?.index ?? '');

  }, [read]);

  // Both throw when it did not work, so that the dialog can show why.
  const land = async (items: Candidate[]) => {

    note(await saveLanded(ws!, folder, items), `status of ${count(items.length, 'request')}`);
    await review(false);

  };

  const move = async (plan: MovePlan) => {

    note(await saveMove(ws!, plan), `${plan.c.id} to ${plan.to}`);

    const key = markKey(plan.c);

    if (read?.marks[key]) {

      await changeTicks(ws!, ticks, (now) => ({ ...now, [key]: undefined }));
      note([ticks], 'ticks');

    }

    setView((v) => ({ ...v, open: v.open.filter((k) => k !== key), closed: v.closed.filter((f) => f !== plan.to) }));
    await review(false);

  };

  const toCommit = useMemo(() => ({ paths: changed.paths, message: `Change candidates: ${changed.notes.join(', ')}` }), [changed]);

  return {
    folder, busy, report, view, look, setDone, toLand, land, move, toCommit,
    groups:    read ? read.groups : undefined,
    marks:     read?.marks ?? {},
    findings:  read?.findings ?? {},
    schemas:   read?.schemas ?? {},
    problems:  read?.problems ?? {},
    blocked:   read?.blocked ?? '',
    change:    (to: Partial<CandidatesView>) => setView((v) => ({ ...v, ...to })),
    fullReview: () => review(true),
    targets:   (c: Candidate) => targetsFor(c, read?.groups?.map((g) => g.folder) ?? [], read?.released ?? []),
    planMove:  (c: Candidate, to: string) => planMove(ws!, folder, released, c, to),
    pushed:    () => setChanged(NOTHING),
  };

}
