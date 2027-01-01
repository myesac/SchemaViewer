// ----------------------------------------------------------------------------------
//  Name:    use-impact.ts
//  Author:  Mark Casey
//
//  Purpose: The impact report of a schema version: reads the data files and the schemas, checks them
//           in a worker, and keeps the result while its window is open. Also opens the reports that
//           were saved, and compares two of them.
//
//  Exported API:
//   • ImpactOf                     → interface
//   • useImpact()                  → what the window needs
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useRef, useState } from 'react';
import type { SchemaToCheck } from '../lib/airline-files';
import { findSchema } from '../lib/candidate-check';
import type { Candidate } from '../lib/candidates';
import { printOf } from '../lib/fingerprint';
import type { Impact, ImpactJob, VersionSchema } from '../lib/impact';
import { reportNames, withChanges } from '../lib/impact-compare';
import { impactReport } from '../lib/impact-report';
import { joinPath } from '../lib/places';
import { isVersion } from '../lib/registry';
import { schemaToCheck } from '../lib/schema-to-check';
import { plain } from '../lib/text';
import { runWorker } from '../lib/worker-run';
import type { Workspace } from '../lib/workspace';

// ── Constants ──────────────────────────────────────────────
const KEY = 'schema-explorer.impact.v1';

// ── Types ──────────────────────────────────────────────────
// What the report is about, and where it goes.
export interface ImpactOf {
  root:     Workspace;                 // the root folder, with the schemas
  released: string;                    // the folder in it with the released schemas
  requests: string;                    // the one with the change requests
  version:  string;
  title:    string;                    // what the schemas are called
  draft:    boolean;                   // the version is not released yet
  schema?:  SchemaToCheck;             // the schema itself, when it is not the one on disk that counts
  items:    Candidate[];               // the change requests for the version
  branch:   string | null;             // see BranchNote
  sending:  string;                    // how a saved report gets to GitHub, for people
  save(text: string): Promise<string>;           // resolves with the name of the file
}

interface Shown {
  report:  string;                     // as Markdown
  impact?: Impact;                     // when it was made just now
  name?:   string;                     // its file, when it is saved
  since?:  string;                     // the earlier report it is compared with
  plain?:  string;                     // the report without the comparison
}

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
export function useImpact(of: ImpactOf) {

  const { root, released, version } = of;
  const [skip, setSkip] = useState(loadSkip);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState<Shown | null>(null);
  const [saved, setSaved] = useState<string[]>([]);              // the reports of this version, the newest first
  const running = useRef<AbortController | null>(null);

  // Nobody waits for it once the window is closed.
  useEffect(() => () => running.current?.abort(), []);

  const dir = joinPath(of.requests, version);

  useEffect(() => {

    let live = true;
    root.list(dir).then((files) => live && setSaved(reportNames(files)), () => undefined);

    return () => {

      live = false;

    };

  }, [root, dir]);

  // A version without a schema file, or with one that cannot be read, is left out. The new one has to be there.
  const read = async (v: string): Promise<VersionSchema | null> => {

    const at = await findSchema(root, released, of.requests, v);
    return at ? { version: v, ...await schemaToCheck(plain(await root.read(at.path)), at.path, root, '2020-12') } : null;

  };

  const run = async (data: Workspace, paths: string[]) => {

    const stop = running.current = new AbortController();
    setBusy('Reading the files…'); setError(''); saveSkip(skip);

    try {

      const target = of.schema ? { ...of.schema, version } : await read(version);

      if (!target) {

        throw new Error(`There is no schema ${version} any more`);

      }

      const versions = (await (await root.folder(released))?.topFolders() ?? []).filter((v) => isVersion(v) && v !== version);
      const others = (await Promise.all(versions.map((v) => read(v).catch(() => null)))).filter((s) => s !== null);
      const files: ImpactJob['files'] = [];

      for (const path of paths) {

        stop.signal.throwIfAborted();
        files.push({ path, text: plain(await data.read(path)) });

      }

      const impact = await runWorker<Impact>(new Worker(new URL('../lib/impact.worker.ts', import.meta.url), { type: 'module' }), { files, target, others, skip } satisfies ImpactJob, (n) => setBusy(`Checking… ${n + 1} done`), stop.signal);
      setDone({ impact, report: impactReport({
        impact, version, title: of.title, draft: of.draft, at: Date.now(), print: await printOf(target.text), data: data.name, skip,
        folder: dir, requests: of.requests, items: of.items,
      }) });

    } catch (e) {

      if (!stop.signal.aborted) {

        setError((e as Error).message);

      }

    }

    setBusy('');

  };

  // Runs something with a file, and shows why it did not work.
  const attempt = async (what: () => Promise<void>) => {

    setError('');

    try {

      await what();

    } catch (e) {

      setError((e as Error).message);

    }

  };

  const open = (name: string) => attempt(async () => setDone({ name, report: plain(await root.read(joinPath(dir, name))) }));

  const save = () => attempt(async () => {

    const name = await of.save(done!.report);
    setDone({ ...done!, name }); setSaved(reportNames([...saved, name]));

  });

  // Adds what changed since an earlier report; '' = no comparison.
  const compareWith = (name: string) => attempt(async () => {

    const report = done!.plain ?? done!.report;
    setDone({ ...done!, since: name, plain: report, report: name ? withChanges(report, plain(await root.read(joinPath(dir, name))), name) : report });

  });

  const again = () => {

    setDone(null); setError('');

  };

  return { skip, setSkip, busy, error, done, saved, run, open, save, compareWith, cancel: () => running.current?.abort(), again };

}
