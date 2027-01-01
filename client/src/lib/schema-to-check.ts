// ----------------------------------------------------------------------------------
//  Name:    schema-to-check.ts
//  Author:  Mark Casey
//
//  Purpose: Gets a schema ready to check data with in a worker: its draft, and the files it refers to.
//
//  Exported API:
//   • schemaToCheck()              → Promise<SchemaToCheck>
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import type { SchemaToCheck } from './airline-files';
import { detectDraft, type Draft } from './drafts';
import { baseUriFor, loadExternals } from './refs';
import { parseJson } from './validator';
import type { Workspace } from './workspace';

// ── Reading ────────────────────────────────────────────────
//
// @param path  - where it is in the folder; undefined = it is not in there
// @param ws    - the folder with the files it refers to
// @param draft - for when the schema does not say which one it uses
//
export async function schemaToCheck(text: string, path: string | undefined, ws: Workspace, draft: Draft): Promise<SchemaToCheck> {

  const { value } = parseJson(text), baseUri = baseUriFor(value, path);
  return { text, baseUri, draft: detectDraft(value) ?? draft, externals: await loadExternals(value, baseUri, ws) };

}
