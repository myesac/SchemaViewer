// ----------------------------------------------------------------------------------
//  Name:    use-check-files.ts
//  Author:  Mark Casey
//
//  Purpose: The Check several files page: what is chosen, and the last result. Kept here so that the
//           result is still there after one of the files was opened.
//
//  Exported API:
//   • CheckFiles                   → type
//   • useCheckFiles()              → CheckFiles
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useState } from 'react';
import type { SchemaChoice } from '../components/StartPage';
import type { SchemaToCheck } from '../lib/airline-files';
import type { FilesCheck, FilesToCheck } from '../lib/check-files';
import { detectDraft, type Draft } from '../lib/drafts';
import { saveLocalFile } from '../lib/files';
import { baseUriFor, loadExternals } from '../lib/refs';
import { csvName } from '../lib/results-csv';
import { rememberedList } from '../lib/session';
import { count, plain } from '../lib/text';
import { parseJson } from '../lib/validator';
import { runWorker } from '../lib/worker-run';
import type { Workspace } from '../lib/workspace';
import { listKey } from './use-documents';
import type { useMessages } from './use-messages';
import type { RegistryState } from './use-registry';

// ── Types ──────────────────────────────────────────────────
export type CheckFiles = ReturnType<typeof useCheckFiles>;

export interface PickedSchema { id: string; name: string; value: SchemaChoice }

interface Input { workspace: Workspace | null; registry: RegistryState; draft: Draft; messages: ReturnType<typeof useMessages> }

// ── Hook ───────────────────────────────────────────────────
export function useCheckFiles({ workspace, registry, draft, messages }: Input) {

  const { attempt, notify } = messages;
  const [of, setOf] = useState(workspace);                 // the folder that what follows is about
  const [picked, setPicked] = useState<string[]>([]);
  const [schema, setSchema] = useState<PickedSchema>();
  const [busy, setBusy] = useState('');
  const [done, setDone] = useState<(FilesCheck & { schema: PickedSchema; at: number }) | null>(null);

  if (of !== workspace) {

    setOf(workspace); setPicked([]); setSchema(undefined); setDone(null);

  }

  const readSchema = async (ws: Workspace, choice: SchemaChoice): Promise<SchemaToCheck> => {

    const path = 'file' in choice ? choice.file.path : undefined;
    const text = plain('file' in choice ? await ws.read(choice.file.path) : await registry.ws!.read(registry.file!.root + choice.version.source_path));
    const { value } = parseJson(text), baseUri = baseUriFor(value, path);
    return { text, baseUri, draft: detectDraft(value) ?? draft, externals: await loadExternals(value, baseUri, ws) };

  };

  // Reads everything from disk again, so changes made since the last check count.
  const run = async (paths: string[], use: PickedSchema) => {

    if (!workspace || busy) {

      return;

    }

    setBusy('Reading the files…');
    await attempt(async () => {

      const { value } = use, files: FilesToCheck['files'] = [];
      const key = listKey('file' in value ? { path: value.file.path } : { released: { schema: value.schema.id, version: value.version.version, path: value.version.source_path! } });
      const toCheck = await readSchema(workspace, value);

      for (const path of paths) {

        files.push({ path, text: plain(await workspace.read(path)) });

      }

      const r = await runWorker<FilesCheck>(new Worker(new URL('../lib/check-files.worker.ts', import.meta.url), { type: 'module' }),
        { files, schema: toCheck, listId: key ? rememberedList(key) : undefined } satisfies FilesToCheck, (n) => setBusy(`Checking ${n + 1} of ${paths.length}…`));
      setDone({ ...r, schema: use, at: Date.now() });

    });
    setBusy('');

  };

  const exportCsv = () => attempt(async () => {

    if (done && await saveLocalFile(csvName(count(done.files.length, 'file'), done.schema.name), done.csv)) {

      notify(`Saved ${count(done.files.reduce((n, f) => n + f.errors, 0), 'error')}`);

    }

  });

  return { picked, setPicked, schema, setSchema, busy, done, run, again: () => setDone(null), exportCsv };

}
