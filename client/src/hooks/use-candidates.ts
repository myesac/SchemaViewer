// ----------------------------------------------------------------------------------
//  Name:    use-candidates.ts
//  Author:  Mark Casey
//
//  Purpose: The Candidates page: reads the change requests, checks those that are not complete
//           against the schema of their version, and keeps the ticks in the file the team shares.
//           It also saves the status, the version, the decision and the text of requests, and the
//           release notes, after the user confirmed that.
//
//  Exported API:
//   • Candidates                   → type
//   • CandidatesView, Editing, Entered → types
//   • useCandidates()              → Candidates
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { checkCandidate, findSchema, readCheckWith, type CheckWith, type Finding, type SchemaFile } from '../lib/candidate-check';
import { idsIn, nextId, planEdit, planEdits, planLanded, saveEdit, saveEdits, saveLanded, saveNew, saveText, targetsFor, type Edit, type EditPlan } from '../lib/candidate-files';
import { INDEX_FILE, newIndex } from '../lib/candidate-index';
import { browserMarks, byHand, changeTicks, checked, forgetBrowserMarks, markKey, readTicks, reviewText, toCheck, type Mark, type Marks } from '../lib/candidate-marks';
import type { NewRequest, Outcome } from '../lib/candidate-text';
import { parseCandidate, readCandidates, type Candidate, type CandidateGroup } from '../lib/candidates';
import { DRAFT_FOLDER, TICKS_FILE } from '../lib/config';
import type { Entry } from '../lib/decisions';
import { GitRepo, loadGitSettings, otherBranch } from '../lib/git/git';
import { relativeLink } from '../lib/md-links';
import { joinPath, type Places } from '../lib/places';
import { isVersion, today } from '../lib/registry';
import { NOTES_FILE, releasedAs, releaseNotes } from '../lib/release-notes';
import { schemaTypes } from '../lib/schema-types';
import { count } from '../lib/text';
import { gapsIn } from '../lib/text-gaps';
import type { Workspace } from '../lib/workspace';
import { writeTexts } from '../lib/write-texts';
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
  goTo?:  string;                  // a request to scroll to, by key
}

interface Read {
  place:    string;                              // the folders this was read from
  others:   string[];                            // the numbers that the requests of other schemas have
  rules:    string;                              // the index with the words and the template, when it is another one
  groups:   CandidateGroup[] | null;             // null = there is no such folder
  marks:    Marks;
  findings: Record<string, Finding>;             // of the requests that were checked just now
  schemas:  Record<string, SchemaFile>;          // the schema of each version that has one
  released: string[];                            // all versions that are released
  problems: Record<string, string>;              // why a version could not be checked
  blocked:  string;                              // why the ticks cannot be saved; '' = they can
  index:    string;                              // the text of the index; '' = there is none
  notes:    Record<string, { draft: boolean }>;  // the release notes of each version that has them; draft = not complete
  branch:   string | null;                       // when the files are not on the main branch: where they are, '' = on none
}

// The text that is being edited, as it is on disk.
// fresh = the file is not there yet.
export type Editing = { c: Candidate } | { version: string; path: string; text: string; fresh?: boolean };

// The decisions of a review that are filled in, but not saved yet. The rows are by key, with the folder
// each request goes to.
export interface Entered { who: string; on: string; rows: Record<string, { outcome: Outcome; reason: string; to: string }> }

interface Changed { paths: string[]; notes: string[] }

// ── Constants ──────────────────────────────────────────────
const NOTHING: Changed = { paths: [], notes: [] };
const firstName = (name: string) => name.trim().split(/\s+/)[0];
const unique = (list: string[]) => [...new Set(list)];

// ── Hook ───────────────────────────────────────────────────
export function useCandidates({ active, registry, places, messages: { attempt, notify } }: { active: boolean; registry: RegistryState; places: Places; messages: Messages }) {

  const { ws, ready, file } = registry;
  const base = file?.root ?? '', known = file !== undefined;        // known: it is clear where the repository starts
  const types = useMemo(() => schemaTypes(file?.catalog, places), [file, places]);
  const [typeId, setTypeId] = useState('');
  const type = types.find((t) => t.id === typeId) ?? types[0];      // the schema whose requests are on screen
  const folder = joinPath(base, type.candidates), released = joinPath(base, type.released), ticks = joinPath(folder, TICKS_FILE);
  const place = ws ? [ws.name, folder, released].join('|') : '';
  const shared = ws ? [ws.name, joinPath(base, places.candidates)].join('|') : '';         // the same for all schemas
  const elsewhere = useMemo(() => types.filter((t) => t !== type).map((t) => joinPath(base, t.candidates)), [types, type, base]);
  const [last, setRead] = useState<Read | null>(null);
  const read = last?.place === place ? last : null;                 // null until it is read; never that of another schema
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState('');                         // of the last full review
  const [changed, setChanged] = useState<Changed>(NOTHING);         // the files that are not on GitHub yet
  const [view, setView] = useState<CandidatesView>({ filter: '', show: 'all', open: [], closed: ['closed'] });
  const [decidedBy, setDecidedBy] = useState('');                   // who decided last
  const [started, setStarted] = useState<Record<string, NewRequest | null>>({});        // new requests whose window was closed, by place
  const [filled, setFilled] = useState<Record<string, Entered | null>>({});
  const unfinished = started[place] ?? null, entered = filled[place] ?? null;
  const setUnfinished = (r: NewRequest | null) => setStarted((all) => ({ ...all, [place]: r })), setEntered = (e: Entered | null) => setFilled((all) => ({ ...all, [place]: e }));
  const [editing, setEditing] = useState<Editing | null>(null);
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

      const repo = new GitRepo((await ws.folder(base) ?? ws).root);
      const isRepo = await repo.isRepo(), branch = await otherBranch(repo);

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
      let marks: Marks | null = null, written = false;

      // Another review was started in the meantime, e.g. for another folder.
      if (mine !== turn.current) {

        return;

      }

      // What the check finds is not saved on another branch: nobody asked for that change there.
      if (!blocked && groups?.length && branch === null) {

        try {

          ({ marks, written } = await changeTicks(ws, ticks, add));
          forgetBrowserMarks(place);

        } catch (e) {

          blocked = (e as Error).message;

        }

      }

      if (!marks) {

        marks = Object.fromEntries(Object.entries(add(before)).flatMap(([k, m]) => (m ? [[k, m]] : [])));

      }

      const notes = Object.fromEntries((await Promise.all((groups ?? []).filter((g) => g.kind === 'version').map(async ({ folder: v }) => {

        const path = joinPath(released, v, NOTES_FILE);
        return await ws.has(path) ? [[v, { draft: gapsIn(await ws.read(path)).length > 0 }] as const] : [];

      }))).flat());

      const others = (await Promise.all(elsewhere.map((f) => idsIn(ws, f)))).flat(), main = joinPath(base, places.candidates, INDEX_FILE);
      const versions = (await (await ws.folder(released))?.topFolders() ?? []).filter(isVersion);
      setRead({ place, others, rules: main !== index && await ws.has(main) ? await ws.read(main) : '', groups, marks, findings, schemas, problems, blocked, branch, notes, released: versions, index: await ws.has(index) ? await ws.read(index) : '' });
      setReport(full ? reviewText(ids, before, marks, findings) : '');

      // Ticks that were saved before, but never sent, are offered too. Without git there is nothing to send.
      if (written || (isRepo && !base && branch === null && await ws.has(ticks) && await repo.changes([ticks]).then((c) => c.length > 0, () => false))) {

        note([ticks], 'ticks');

      }

    }, 'The change candidates could not be read');

    if (mine === turn.current) {

      setBusy(false);

    }

  }, [ws, ready, known, base, folder, released, ticks, place, places.candidates, elsewhere, attempt, withSchema, note]);

  useEffect(() => {

    if (active) {

      review(false);

    }

  }, [active, review]);

  // Another root folder has other files. What changed for another schema still has to be sent.
  useEffect(() => setChanged(NOTHING), [shared]);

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

  // Shows a request, in whatever group it is.
  const goTo = (key: string, before = key) => setView((v) => ({ filter: '', show: 'all', open: [...v.open.filter((k) => k !== before && k !== key), key], closed: v.closed.filter((f) => !key.startsWith(`${f}/`)), goTo: key }));

  // A request that leaves a version does not keep its tick.
  const forgetTicks = async (keys: string[]) => {

    const gone = keys.filter((key) => read?.marks[key]);

    if (gone.length) {

      await changeTicks(ws!, ticks, (now) => ({ ...now, ...Object.fromEntries(gone.map((key) => [key, undefined])) }));
      note([ticks], 'ticks');

    }

  };

  const edit = async (plan: EditPlan, decision?: NonNullable<Edit['decision']>) => {

    const key = markKey(plan.c), moves = plan.to !== plan.c.folder;
    note(await saveEdit(ws!, plan), [plan.c.id, decision?.outcome.toLowerCase(), moves && `to ${plan.to}`].filter(Boolean).join(' '));

    if (decision) {

      setDecidedBy(decision.who);

    }

    await forgetTicks(moves ? [key] : []);
    await review(false);
    goTo(markKey({ ...plan.c, folder: plan.to }), key);

  };

  // Saves the decisions on several requests together: all of them, or none.
  const decideAll = async (list: Entry[]) => {

    const plan = await planEdits(ws!, folder, released, list.map(({ c, decision, to }) => ({ c, edit: { decision, to } })));
    note(await saveEdits(ws!, plan), `decisions on ${list.map((x) => x.c.id).join(', ')}`);
    setDecidedBy(list[0].decision.who); setEntered(null);
    await forgetTicks(plan.plans.filter((p) => p.to !== p.c.folder).map((p) => markKey(p.c)));
    await review(false);
    notify(`${count(list.length, 'decision')} recorded`);

  };

  const create = async (r: NewRequest) => {

    const main = joinPath(base, places.candidates, INDEX_FILE), index = joinPath(folder, INDEX_FILE);
    note(await saveNew(ws!, folder, r, { folders: elsewhere, template: read?.rules, first: type.main ? '' : newIndex(type.title, relativeLink(index, main)) }), `add ${r.id}`);
    setUnfinished(null);
    await review(false);
    goTo(markKey(r));

  };

  // A text is read again when someone starts to edit it, as it can be changed since the page was opened.
  const startText = (c: Candidate) => attempt(async () => setEditing({ c: parseCandidate(await ws!.read(joinPath(folder, c.folder, c.file)), c.folder, c.file) }), 'The request could not be read');

  const startNotes = (version: string) => attempt(async () => {

    const path = joinPath(released, version, NOTES_FILE);
    setEditing({ version, path, text: await ws!.read(path) });

  }, 'The release notes could not be read');

  // The requests in a schema that was released without release notes; none when there is nothing to write.
  const forNotes = (version: string) => (file && read?.schemas[version]?.draft === false && !read.notes[version] ? read.groups?.find((g) => g.kind === 'version' && g.folder === version)?.items.filter((c) => read.marks[markKey(c)]?.done) ?? [] : []);

  const draftNotes = (version: string) => {

    const path = joinPath(released, version, NOTES_FILE);
    setEditing({ version, path, fresh: true, text: releaseNotes({ ...releasedAs(file!.catalog, type.released, version, read!.released), path, catalog: file!.path, folder, items: forNotes(version) }) });

  };

  const saveEditing = async (text: string) => {

    if (!editing) {

      return;

    }

    if ('c' in editing) {

      note(await saveText(ws!, folder, editing.c, text), `edit ${editing.c.id}`);

    } else {

      if (editing.fresh && await ws!.has(editing.path)) {

        throw new Error(`${editing.path} was made by something else in the meantime. Copy your text, close this window and open the release notes again.`);

      }

      await (editing.fresh ? ws!.write(editing.path, `${text.trimEnd()}\n`) : writeTexts(ws!, [{ path: editing.path, before: editing.text, after: `${text.trimEnd()}\n` }]));
      note([editing.path], `release notes of ${editing.version}`);

    }

    await review(false);

    if ('c' in editing) {

      goTo(markKey(editing.c));

    }

  };

  //
  // Saves an impact report beside the requests of a version. It never replaces an earlier one.
  // @param requests - the change candidates folder, when it is that of another schema
  // @returns the name of the file
  //
  const saveReport = async (version: string, text: string, requests = folder) => {

    const names = ['impact-report.md', `impact-report-${today()}.md`], dir = joinPath(requests, version), there = new Set(await ws!.list(dir));

    for (let i = 2; there.has(names.at(-1)!); i++) {

      names.push(`impact-report-${today()}-${i}.md`);

    }

    const name = names.find((n) => !there.has(n))!;
    await ws!.write(joinPath(dir, name), text);
    note([joinPath(dir, name)], `impact report of ${version}`);
    return name;

  };

  // It is in a schema that is released, so it cannot leave its version any more.
  const isReleased = (c: Candidate) => /^landed\b/i.test(c.status) || (!!read?.marks[markKey(c)]?.done && read.schemas[c.folder]?.draft === false);

  const toCommit = useMemo(() => ({ paths: changed.paths, message: `Change candidates: ${changed.notes.join(', ')}` }), [changed]);

  return {
    folder, released, busy, report, view, look, setDone, toLand, land, edit, decideAll, entered, setEntered, create, unfinished, setUnfinished, isReleased, toCommit,
    editing, startText, startNotes, forNotes, draftNotes, saveReport, saveEditing, stopEditing: () => setEditing(null),
    groups:    read ? read.groups : undefined,
    marks:     read?.marks ?? {},
    findings:  read?.findings ?? {},
    schemas:   read?.schemas ?? {},
    problems:  read?.problems ?? {},
    blocked:   read?.blocked ?? '',
    index:     read?.index ?? '',
    notes:     read?.notes ?? {},
    schemaTitle: type.title,
    types, type,
    choose:    (id: string, key?: string) => {           // shows the requests of another schema, at one of them

      setTypeId(id); setReport('');

      if (key) {

        goTo(key);

      }

    },
    // What a reload would lose, for all schemas.
    kept: { request: Object.values(started).some(Boolean), decisions: Object.values(filled).reduce((n, e) => n + Object.keys(e?.rows ?? {}).length, 0) },
    otherBranch: read?.branch ?? null,
    folders: {                             // the one without a version, and the closed ones
      open:   read?.groups?.find((g) => g.kind === 'open')?.folder ?? 'unassigned',
      closed: read?.groups?.find((g) => g.kind === 'closed')?.folder ?? 'closed',
    },
    me:        firstName(loadGitSettings().name),
    decider:   decidedBy || firstName(loadGitSettings().name),
    change:    (to: Partial<CandidatesView>) => setView((v) => ({ ...v, ...to })),
    fullReview: () => review(true),
    nextId:    () => nextId([...read?.groups?.flatMap((g) => g.items.map((c) => c.id)) ?? [], ...read?.others ?? []], read?.index ?? ''),
    targets:   (c: Pick<Candidate, 'folder' | 'breaking'>) => targetsFor(c, read?.groups?.map((g) => g.folder) ?? [], read?.released ?? []),
    planEdit:  (c: Candidate, to: Edit) => planEdit(ws!, folder, released, c, to),
    pushed:    () => setChanged(NOTHING),
    // These went to GitHub from another window.
    sent:      (paths: string[]) => setChanged((c) => (c.paths.every((p) => paths.includes(p)) ? NOTHING : { ...c, paths: c.paths.filter((p) => !paths.includes(p)) })),
  };

}
