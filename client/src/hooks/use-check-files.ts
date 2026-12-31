// ----------------------------------------------------------------------------------
//  Name:    use-check-files.ts
//  Author:  Mark Casey
//
//  Purpose: The Check data files page: what is chosen, and the last result. Kept here so that the
//           result is still there after one of the files was opened.
//
//  Exported API:
//   • CheckFiles                   → type
//   • useCheckFiles()              → CheckFiles
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useMemo, useRef, useState } from 'react';
import { schemaOptions, type SchemaChoice } from '../components/StartPage';
import type { SchemaToCheck } from '../lib/airline-files';
import type { FilesCheck, FilesToCheck } from '../lib/check-files';
import { detectDraft } from '../lib/drafts';
import { saveLocalFile } from '../lib/files';
import { applyFixes, type Change } from '../lib/fix-all';
import { loadLast, saveLast, tickedAgain } from '../lib/last-files';
import { changesSince, forgetResults, loadResults, saveResults, withResults, type LastResults, type Since } from '../lib/last-results';
import { baseUriFor, loadExternals } from '../lib/refs';
import { exportName, exportText, type ExportKind } from '../lib/results-json';
import { rememberedList } from '../lib/session';
import { count, plain } from '../lib/text';
import { parseJson } from '../lib/validator';
import { runWorker } from '../lib/worker-run';
import { writeTexts, type TextChange } from '../lib/write-texts';
import type { Workspace, WorkspaceFile } from '../lib/workspace';
import { listKey, type Documents } from './use-documents';
import type { useMessages } from './use-messages';
import type { RegistryState } from './use-registry';
import type { SchemaFolder } from './use-schema-folder';

// ── Types ──────────────────────────────────────────────────
export type CheckFiles = ReturnType<typeof useCheckFiles>;

export interface PickedSchema { id: string; name: string; value: SchemaChoice }

// A correction that was saved in the files.
interface Correction { changes: TextChange[]; places: number; note: string; pushed: boolean }

interface Input { workspace: Workspace | null; files: WorkspaceFile[]; registry: RegistryState; schemaFolder: SchemaFolder; docs: Documents; messages: ReturnType<typeof useMessages> }

// ── Hook ───────────────────────────────────────────────────
export function useCheckFiles({ workspace, files: inFolder, registry, schemaFolder, docs, messages }: Input) {

  const { attempt, notify } = messages;
  const [of, setOf] = useState(workspace);                 // the folder that what follows is about
  const [ticked, setPicked] = useState<string[] | null>(null);       // null = as last time
  const [chosen, setSchema] = useState<PickedSchema>();
  const [busy, setBusy] = useState('');
  const running = useRef<AbortController | null>(null);     // the check that can be cancelled
  const [canCancel, setCanCancel] = useState(false);
  const [done, setDone] = useState<(FilesCheck & { schema: PickedSchema; texts: Map<string, string>; at: number; before: LastResults | null; since: Since | null }) | null>(null);
  const [fixes, setFixes] = useState<Correction[]>([]);     // the last one can be put back

  if (of !== workspace) {

    setOf(workspace); setPicked(null); setSchema(undefined); setDone(null); setFixes([]);

  }

  // The files of another folder are not worth waiting for.
  useEffect(() => () => running.current?.abort(), [workspace]);

  // What was checked last in this folder is ticked again, so that a regular check takes one click.
  const dataPaths = useMemo(() => inFolder.filter((f) => f.kind === 'data').map((f) => f.path), [inFolder]);
  const last = useMemo(() => (workspace ? loadLast(workspace.name) : null), [workspace]);
  const again = useMemo(() => (last ? tickedAgain(last, dataPaths) : []), [last, dataPaths]);
  const schemas = useMemo(() => schemaOptions(schemaFolder.files, schemaFolder.from, registry), [schemaFolder.files, schemaFolder.from, registry]);
  const picked = ticked ?? again;
  const schema: PickedSchema | undefined = schemas.find((o) => o.id === (chosen?.id ?? last?.schema));

  const readSchema = async (ws: Workspace, choice: SchemaChoice): Promise<SchemaToCheck> => {

    const path = 'file' in choice ? choice.file.path : undefined, from = 'file' in choice && choice.from ? choice.from.ws : ws;
    const text = plain('file' in choice ? await from.read(choice.file.path) : await registry.ws!.read(registry.file!.root + choice.version.source_path));
    const { value } = parseJson(text), baseUri = baseUriFor(value, path);
    return { text, baseUri, draft: detectDraft(value) ?? docs.draft, externals: await loadExternals(value, baseUri, from) };

  };

  const check = async (ws: Workspace, paths: string[], use: PickedSchema, signal: AbortSignal) => {

    const { value } = use, files: FilesToCheck['files'] = [];
    const key = listKey('file' in value ? value.from ? { outside: { folder: value.from.label, path: value.file.path } } : { path: value.file.path } : { released: { schema: value.schema.id, version: value.version.version, path: value.version.source_path! } });
    const toCheck = await readSchema(ws, value);

    for (const path of paths) {

      signal.throwIfAborted();
      files.push({ path, text: plain(await ws.read(path)) });

    }

    const r = await runWorker<FilesCheck>(new Worker(new URL('../lib/check-files.worker.ts', import.meta.url), { type: 'module' }),
      { files, schema: toCheck, listId: key ? rememberedList(key) : undefined } satisfies FilesToCheck, (n) => setBusy(`Checking ${n + 1} of ${paths.length}…`), signal);
    signal.throwIfAborted();

    // Checking again on this page still compares with the check from before it, so that all that was
    // corrected in the meantime is seen.
    const kept = await loadResults(ws.name, use.id), before = done?.before ?? kept, at = Date.now();
    signal.throwIfAborted();
    setDone({ ...r, schema: use, texts: new Map(files.map((f) => [f.path, f.text])), at, before, since: changesSince(before, r.errors, toCheck.text) });
    void saveResults(ws.name, use.id, withResults(kept, r.errors, toCheck.text, at, (path) => dataPaths.includes(path)));

  };

  // Reads everything from disk again, so changes made since the last check count.
  const run = async (paths: string[], use: PickedSchema) => {

    if (!workspace || busy) {

      return;

    }

    if (!done) {

      setPicked(paths); setSchema(use); saveLast(workspace.name, paths, dataPaths, use.id);

    }

    const stop = running.current = new AbortController();
    setBusy('Reading the files…'); setCanCancel(true);
    await attempt(() => check(workspace, paths, use, stop.signal).catch((e: unknown) => {

      // The last result stays, as nothing has replaced it.
      if (!stop.signal.aborted) {

        throw e;

      }

    }));
    setBusy(''); setCanCancel(false);

  };

  // Writes the files, and checks everything again. Resolves true when they were saved.
  const write = async (changes: TextChange[]) => {

    const open = docs.dirty.data && changes.find((c) => c.path === docs.data.path);

    if (open) {

      notify(`${open.path} is open with changes that are not saved. Save it or undo the changes, and check again.`, 'err'); return false;

    }

    setBusy('Saving the files…');
    const ok = !!workspace && !!done && await attempt(() => writeTexts(workspace, changes));
    setBusy('');

    if (ok) {

      changes.forEach((c) => docs.dataWritten(c.path, c.after));
      void run(done.files.map((f) => f.path), done.schema);

    }

    return ok;

  };

  // @param note - what is corrected, for the commit message
  const fix = async (list: Change[], note: string) => {

    const byFile = new Map<string, Change[]>();

    for (const c of list) {

      const mine = byFile.get(c.file!);
      mine ? mine.push(c) : byFile.set(c.file!, [c]);

    }

    const changes = [...byFile].map(([path, mine]): TextChange => {

      const before = done!.texts.get(path)!;
      return { path, before, after: applyFixes(before, mine) };

    });
    const ok = await write(changes);

    if (ok) {

      setFixes([...fixes, { changes, places: list.length, note, pushed: false }]);

    }

    return ok;

  };

  const putBack = async () => {

    const last = fixes.at(-1);
    const changes = last?.changes.map((c): TextChange => ({ path: c.path, before: c.after, after: c.before })) ?? [];

    if (last && await write(changes)) {

      // What was pushed already needs another commit to undo it.
      setFixes([...fixes.slice(0, -1), ...(last.pushed ? [{ ...last, changes, note: `undo “${last.note}”`, pushed: false }] : [])]);
      notify(`${count(changes.length, 'file')} put back`);

    }

  };

  // The files to commit after a correction; other changes in the folder are left alone.
  const toCommit = useMemo(() => {

    const open = fixes.filter((f) => !f.pushed);
    return { paths: [...new Set(open.flatMap((f) => f.changes.map((c) => c.path)))], message: `Correct data: ${[...new Set(open.map((f) => f.note))].join(', ')}` };

  }, [fixes]);

  const pushed = () => {

    setFixes((all) => all.map((f) => ({ ...f, pushed: true }))); notify('Pushed to GitHub');

  };

  const chooseOthers = () => {

    setDone(null); setFixes([]);

  };

  // After newer commits were pulled: the files on disk are different now.
  const pulled = async () => {

    await attempt(docs.reloadFromDisk);

    if (done) {

      setFixes([]); void run(done.files.map((f) => f.path), done.schema);

    }

  };

  const forget = () => attempt(async () => {

    if (workspace && done) {

      await forgetResults(workspace.name, done.schema.id);
      setDone({ ...done, before: null, since: null }); notify('The earlier results are forgotten');

    }

  });

  const exportErrors = (kind: ExportKind) => attempt(async () => {

    if (done && await saveLocalFile(exportName(count(done.files.length, 'file'), done.schema.name, kind), exportText(kind, done.exported, done.schema.name, new Date(done.at)))) {

      notify(`Saved ${count(done.files.reduce((n, f) => n + f.errors, 0), 'error')}`);

    }

  });

  return { picked, setPicked, asLast: !ticked && picked.length > 0, schemas, schema, setSchema, busy, cancel: canCancel ? () => running.current?.abort() : undefined, done, run, again: chooseOthers, exportErrors, pulled, forget, saved: fixes.at(-1), toCommit, pushed, fix, putBack };

}
