// ----------------------------------------------------------------------------------
//  Name:    validator.worker.ts
//  Author:  Mark Casey
//
//  Purpose: Runs validateAll off the main thread, so compiling a large schema does not
//           freeze typing. External schemas are sent only when they change, so the
//           validator's compiled-schema cache keeps working between messages.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { validateAll } from './validator';
import type { External } from './refs';
import type { ValidationRequest } from './validation-client';

// ── State ──────────────────────────────────────────────────
let externals: Record<string, External> = {};
let externalsVersion = -1;

// ── Messages ───────────────────────────────────────────────
self.onmessage = (e: MessageEvent<ValidationRequest>) => {

  const r = e.data;

  if (r.externals && r.externalsVersion !== externalsVersion) {

    externals = r.externals;
    externalsVersion = r.externalsVersion;

  }

  try {

    self.postMessage({ id: r.id, result: validateAll(r.schemaText, r.dataText, r.draft, externals, r.baseUri, r.listId, r.max) });

  } catch (err) {

    self.postMessage({ id: r.id, error: (err as Error).message });

  }

};
