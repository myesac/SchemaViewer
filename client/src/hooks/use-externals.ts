// ----------------------------------------------------------------------------------
//  Name:    use-externals.ts
//  Author:  Mark Casey
//
//  Purpose: Loads the schemas that external $refs point to from the open folder,
//           recursively, and reloads them when the folder or its files change.
//
//  Exported API:
//   • useExternals()                → Record<string, External>
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useRef, useState } from 'react';
import { baseUriFor, externalDocs, resolveExternal, type External } from '../lib/refs';
import type { Workspace, WorkspaceFile } from '../lib/workspace';

interface Input {
  schemaText: string;
  value:      unknown;               // parsed schema, undefined while it has syntax errors
  baseUri?:   string;
  workspace:  Workspace | null;      // null when no folder is open or access is pending
  files:      WorkspaceFile[];
  docPath?:   string;
}

export function useExternals({ schemaText, value, baseUri, workspace, files, docPath }: Input): Record<string, External> {

  const [externals, setExternals] = useState<Record<string, External>>({});
  const round = useRef(0);     // goes up on every reload, so slow reads of an earlier folder are ignored

  // Reload referenced files whenever the folder, its files or this document's location change.
  useEffect(() => {

    round.current++;
    setExternals({});

  }, [workspace, files, docPath]);

  // Load referenced schemas (by $id or relative path), and the schemas they reference.
  useEffect(() => {

    if (value === undefined) {

      return;

    }

    const t = setTimeout(() => {

      const need = externalDocs(value, baseUri).filter((u) => !externals[u]);

      for (const e of Object.values(externals)) {

        if (e.status === 'ok') {

          need.push(...externalDocs(e.schema, baseUriFor(e.schema, e.path)).filter((u) => !externals[u]));

        }

      }

      const uniq = [...new Set(need)];

      if (!uniq.length) {

        return;

      }

      setExternals((x) => ({ ...x, ...Object.fromEntries(uniq.map((u) => [u, { status: 'loading' } as External])) }));

      const mine = round.current;

      for (const u of uniq) {

        resolveExternal(u, workspace).then((r) => mine === round.current && setExternals((x) => ({ ...x, [u]: r })));

      }

    }, 400);
    return () => clearTimeout(t);

  }, [schemaText, externals, baseUri, workspace]);

  return externals;

}
