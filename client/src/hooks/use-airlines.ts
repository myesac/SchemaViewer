// ----------------------------------------------------------------------------------
//  Name:    use-airlines.ts
//  Author:  Mark Casey
//
//  Purpose: The state behind the Airline files page: the main file, its split into one file
//           for each ICAO, the schema made from them, and whether they all agree.
//
//  Exported API:
//   • Airlines                     → type
//   • useAirlines()                → Airlines
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { checkInWorker } from '../lib/airline-check';
import { loadLinks, loadSource, mainFileOf, planSplit, saveLink, verifyAligned, writeSplit, type FileCheck, type Link, type Source } from '../lib/airline-files';
import { inferSchema, type InferOptions } from '../lib/infer';
import { count, fileName } from '../lib/text';
import type { Documents } from './use-documents';
import type { Messages } from './use-messages';
import type { Schema } from './use-schema';
import type { Validation } from './use-validation';
import type { useWorkspace } from './use-workspace';

// ── Types ──────────────────────────────────────────────────
export type Airlines = ReturnType<typeof useAirlines>;

interface Input {
  active:   boolean;                          // the page is on screen
  docs:     Documents;
  schema:   Schema;
  check:    Validation;
  folder:   ReturnType<typeof useWorkspace>;
  messages: Messages;
}

// ── Hook ───────────────────────────────────────────────────
export function useAirlines({ active, docs, schema, check, folder, messages }: Input) {

  const { workspace, wsReady, wsFiles, setWsFiles } = folder;
  const { attempt, askUser, notify } = messages;
  const doc = docs.schema;
  const [links, setLinks] = useState(loadLinks);
  // The page goes on with the schema that is open, if it was made here.
  const [main, setMain] = useState(() => doc.from ?? mainFileOf(links, doc.path));
  const [source, setSource] = useState<Source | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');                         // what is being done now
  const [checked, setChecked] = useState<{ key: string; result: FileCheck } | null>(null);
  const [released, setReleased] = useState<{ key: string; name: string } | null>(null);
  const round = useRef(0);                                      // so a slow read of an earlier file is ignored

  const link = useMemo((): Link => (main && links[main]) || {}, [links, main]);
  const plan = useMemo(() => (source && source.main === main ? planSplit(source, link) : null), [source, main, link]);

  const remember = useCallback((file: string, change: Partial<Link>) => setLinks(saveLink(file, { ...loadLinks()[file], ...change })), []);

  // ── the files ───────────────────────────────────────────
  const reload = useCallback(async (): Promise<Source | null> => {

    const mine = ++round.current;

    if (!main || !workspace || !wsReady) {

      setSource(null); return null;

    }

    try {

      const s = await loadSource(workspace, main);

      if (mine === round.current) {

        setSource(s); setError('');

      }

      return s;

    } catch (e) {

      if (mine === round.current) {

        setSource(null); setError((e as Error).message);

      }

      return null;

    }

  }, [main, workspace, wsReady]);

  // The files may have been changed while another page was open.
  useEffect(() => {

    if (active) {

      reload();

    }

  }, [active, reload]);

  // Runs one step at a time, and shows its error, if any.
  const step = async (what: string, run: () => Promise<unknown>) => {

    setBusy(what);
    await attempt(run);
    setBusy('');

  };

  const split = async (remove: string[]) => {

    if (!workspace || !source || !plan) {

      return;

    }

    if (remove.length && await askUser({ title: `Delete ${count(remove.length, 'file')}?`, danger: true, confirmLabel: 'Delete',
      message: `${remove.join(', ')} will be deleted from ${source.folder}. This cannot be undone here.` }) !== 'confirm') {

      return;

    }

    await step('Writing the files…', async () => {

      await writeSplit(workspace, source, plan, remove, (n) => setBusy(`Writing the files… ${n}`));
      setWsFiles([...await workspace.scan()]);
      await reload();
      notify(remove.length ? 'The airline files are up to date' : `${count(plan.items.filter((x) => x.state !== 'same').length, 'file')} written to ${source.folder}`);

    });

  };

  // ── the schema ──────────────────────────────────────────
  // The open schema belongs to this main file: it was made from it, or saved for it.
  const mine = !!main && !schema.none && (doc.from ? doc.from === main : !!doc.path && doc.path === link.schema);
  const saved = mine && !!doc.path && !docs.dirty.schema;
  const key = plan ? `${docs.draft}\n${doc.text}\n${plan.key}` : '';
  const result = mine && checked && checked.key === key ? checked.result : null;
  const { from, path } = doc;

  useEffect(() => {

    if (from && path && links[from]?.schema !== path) {

      remember(from, { schema: path });

    }

  }, [from, path, links, remember]);

  const create = (o: InferOptions) => step('Creating the schema…', async () => {

    if (plan && main) {

      const value = inferSchema(plan.items.map((x) => JSON.parse(x.text)), docs.draft, o);
      const first = wsFiles.find((f) => f.path === plan.items[0].path);
      await docs.newFromFiles(value, main, first);

    }

  });

  const runCheck = () => step('Checking…', async () => {

    const now = await reload();
    const p = now && planSplit(now, link);

    if (!p?.ready) {

      throw new Error('The airline files have changed. Split the main file again first.');

    }

    const r = await checkInWorker(p.items, { text: doc.text, draft: docs.draft, externals: check.externals, baseUri: schema.baseUri }, (n) => setBusy(`Checking… ${n} of ${p.items.length}`));
    setChecked({ key: `${docs.draft}\n${doc.text}\n${p.key}`, result: r });

  });

  const openEarlier = () => {

    const file = wsFiles.find((f) => f.path === link.schema);

    if (file) {

      docs.openToCheck(file, 'schema');

    }

  };

  const openAirline = (name: string) => {

    const item = plan?.items.find((x) => x.name === name);
    const file = wsFiles.find((f) => f.path === item?.path);

    if (file) {

      docs.openToCheck(file, 'data');

    }

  };

  // ── promoting ───────────────────────────────────────────
  // Also when promoting from another page, a schema made here brings its airline files along.
  const owner = doc.from ?? mainFileOf(links, doc.path);
  const release = owner ? {
    main: owner,
    verify: async () => {

      if (!workspace || !wsReady) {

        throw new Error('Reconnect your data folder first, so the airline files can be checked.');

      }

      if (!doc.path) {

        throw new Error('Save the schema first.');

      }

      return verifyAligned(workspace, owner, links[owner] ?? {}, { text: doc.text, draft: docs.draft, path: doc.path, externals: check.externals, baseUri: schema.baseUri }, checkInWorker);

    },
  } : undefined;

  return {
    main, choose: (file: string | undefined) => {

      setMain(file); setSource(null); setError('');

    },
    source, plan, error, busy, reload,
    chooseList: (id: string) => main && remember(main, { listId: id, skip: [] }),
    include: (name: string, on: boolean) => main && remember(main, { skip: on ? (link.skip ?? []).filter((x) => x !== name) : [...(link.skip ?? []), name] }),
    skipped: link.skip ?? [], split,
    mine, saved, create, openAirline, openEarlier, useOpenSchema: () => main && docs.setFrom(main),
    earlier: !mine && link.schema ? wsFiles.find((f) => f.path === link.schema) : undefined,
    result, stale: mine && !!checked && !result, runCheck,
    release, released: released && released.key === key ? released.name : '', onReleased: (name: string) => setReleased({ key, name }),
    // Beside the main file, or in the matching schema folder if there is one.
    suggestedPath: () => {

      const at = main ?? '', cut = at.lastIndexOf('/') + 1, dir = at.slice(0, Math.max(0, cut - 1));
      const schemas = dir.replace(/data-?files|data/i, 'schemas');
      const target = schemas !== dir && workspace?.folders.includes(schemas) ? schemas : dir;
      return `${target ? `${target}/` : ''}${fileName(at).replace(/\.json$/i, '')}.schema.json`;

    },
  };

}
