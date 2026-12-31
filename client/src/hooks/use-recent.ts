// ----------------------------------------------------------------------------------
//  Name:    use-recent.ts
//  Author:  Mark Casey
//
//  Purpose: Remembers which files were worked on and the result of checking them, while they
//           have no unsaved changes.
//
//  Exported API:
//   • useRecent()                  → { recent, clearRecent }
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useState } from 'react';
import { addRecent, loadRecent, saveRecent, type Recent } from '../lib/recent';
import { verdictOf } from '../lib/verdict';
import type { Documents } from './use-documents';
import type { Validation } from './use-validation';

// ── Constants ──────────────────────────────────────────────
const SETTLE_MS = 1000;               // opening the data and then the schema is one entry

// ── Hook ───────────────────────────────────────────────────
//
// @param active - the workspace is on screen
// @param folder - the name of the open folder
//
export function useRecent({ active, folder, docs, check }: { active: boolean; folder: string | undefined; docs: Documents; check: Validation }) {

  const [recent, setRecent] = useState(loadRecent);
  const { schema, data, dirty } = docs;
  const { result, current, listName } = check;
  const hasSchema = schema.path || schema.outside || schema.released, hasData = !!data.text.trim();
  // Data in no file, or changed, gives a result that opening the files would not give again.
  const usable = active && folder && current && !result.loadingRefs && !dirty.schema && !dirty.data && (data.path || !hasData) && (data.path || hasSchema);
  const { kind, text } = verdictOf(result, listName);

  // As text, so the effect runs only when something is different.
  const entry = usable ? JSON.stringify({
    folder, data: data.path, schema: schema.path ? { path: schema.path } : schema.outside ? { outside: schema.outside } : schema.released && { released: schema.released },
    result: hasSchema && hasData && kind !== 'none' ? { ok: kind === 'ok', text } : undefined,
  }) : '';

  useEffect(() => {

    if (!entry) {

      return;

    }

    const t = window.setTimeout(() => setRecent((list) => {

      const next = addRecent(list, { ...JSON.parse(entry) as Omit<Recent, 'at'>, at: Date.now() });
      saveRecent(next);
      return next;

    }), SETTLE_MS);
    return () => window.clearTimeout(t);

  }, [entry]);

  return {
    recent,
    clearRecent: () => {

      setRecent([]); saveRecent([]);

    },
  };

}
