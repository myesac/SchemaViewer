// ----------------------------------------------------------------------------------
//  Name:    use-impact.ts
//  Author:  Mark Casey
//
//  Purpose: The impact report of a schema version: reads the data files and the schemas, checks them
//           in a worker, and keeps the result while its window is open.
//
//  Exported API:
//   • useImpact()                  → what the window needs
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useRef, useState } from 'react';
import { findSchema } from '../lib/candidate-check';
import type { Impact, ImpactJob, VersionSchema } from '../lib/impact';
import { impactReport } from '../lib/impact-report';
import { joinPath } from '../lib/places';
import { schemaToCheck } from '../lib/schema-to-check';
import { plain } from '../lib/text';
import { runWorker } from '../lib/worker-run';
import type { Workspace } from '../lib/workspace';
import type { Candidates } from './use-candidates';

// ── Constants ──────────────────────────────────────────────
const KEY = 'schema-explorer.impact.v1';

// ── Airlines to leave out ──────────────────────────────────
function loadSkip(): string {

  try {

    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { skip?: unknown } | null;
    return typeof saved?.skip === 'string' ? saved.skip : '';

  } catch {

    return '';

  }

}

function saveSkip(skip: string): void {

  try {

    localStorage.setItem(KEY, JSON.stringify({ skip }));

  } catch { /* storage is full or blocked: it is just not remembered */ }

}

// ── Hook ───────────────────────────────────────────────────
//
// @param root    - the root folder, with the schemas
// @param version - the one to look at
//
export function useImpact(cand: Candidates, root: Workspace, version: string) {

  const [skip, setSkip] = useState(loadSkip);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ impact: Impact; report: string } | null>(null);
  const running = useRef<AbortController | null>(null);

  // Nobody waits for it once the window is closed.
  useEffect(() => () => running.current?.abort(), []);

  // A version without a schema file, or with one that cannot be read, is left out. The new one has to be there.
  const read = async (v: string): Promise<VersionSchema | null> => {

    const at = await findSchema(root, cand.released, cand.folder, v);
    return at ? { version: v, ...await schemaToCheck(plain(await root.read(at.path)), at.path, root, '2020-12') } : null;

  };

  const run = async (data: Workspace, paths: string[]) => {

    const stop = running.current = new AbortController();
    setBusy('Reading the files…'); setError(''); saveSkip(skip);

    try {

      const target = await read(version);

      if (!target) {

        throw new Error(`There is no schema ${version} any more`);

      }

      const others = (await Promise.all(cand.releasedVersions.filter((v) => v !== version).map((v) => read(v).catch(() => null)))).filter((s) => s !== null);
      const files: ImpactJob['files'] = [];

      for (const path of paths) {

        stop.signal.throwIfAborted();
        files.push({ path, text: plain(await data.read(path)) });

      }

      const impact = await runWorker<Impact>(new Worker(new URL('../lib/impact.worker.ts', import.meta.url), { type: 'module' }), { files, target, others, skip } satisfies ImpactJob, (n) => setBusy(`Checking… ${n + 1} done`), stop.signal);
      setDone({ impact, report: impactReport({
        impact, version, title: cand.schemaTitle, draft: !!cand.schemas[version]?.draft, at: Date.now(), data: data.name, skip,
        folder: joinPath(cand.folder, version), requests: cand.folder, items: cand.groups?.find((g) => g.folder === version)?.items ?? [],
      }) });

    } catch (e) {

      if (!stop.signal.aborted) {

        setError((e as Error).message);

      }

    }

    setBusy('');

  };

  return { skip, setSkip, busy, error, done, run, cancel: () => running.current?.abort(), again: () => setDone(null) };

}
