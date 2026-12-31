// ----------------------------------------------------------------------------------
//  Name:    verdict.ts
//  Author:  Mark Casey
//
//  Purpose: The result of checking the data in one sentence, for the top of the page.
//
//  Exported API:
//   • Verdict                      → interface
//   • verdictOf()                  → Verdict
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { count } from './text';
import type { ValidationResult } from './validator';

// ── Types ──────────────────────────────────────────────────
export interface Verdict {
  kind:   'ok' | 'bad' | 'none';               // none = there is no result yet
  text:   string;
  share?: number;                              // the part of the entries that match, 0 to 1
}

// ── The verdict ────────────────────────────────────────────
//
// @param listName - the list whose entries are checked, if the schema describes entries
// @param checking - the result is not for what is open now
//
export function verdictOf(result: ValidationResult, listName?: string, checking = false): Verdict {

  const { entries, dataValid, dataErrors, dataProblems, loadingRefs, schemaUsable } = result;

  if (checking) {

    return { kind: 'none', text: 'Checking the data…' };

  }

  // Only a rule of a schema has a place in it, so these are mistakes in the JSON itself.
  if (dataProblems.length && dataProblems.every((p) => !p.schemaPath)) {

    return { kind: 'bad', text: 'The data is not valid JSON' };

  }

  if (loadingRefs) {

    return { kind: 'none', text: 'Checking the data…' };

  }

  if (!schemaUsable || dataValid === null) {

    return { kind: 'none', text: 'The data is not checked yet. Fix the errors in the schema first.' };

  }

  if (entries) {

    const right = entries.total - entries.invalid;
    return { kind: dataValid ? 'ok' : 'bad', share: right / entries.total,
      text: `${right} of ${entries.total} entries${listName ? ` in “${listName}”` : ''} match the schema` };

  }

  return dataValid ? { kind: 'ok', text: 'The data matches the schema' } : { kind: 'bad', text: `The data does not match the schema: ${count(dataErrors, 'error')}` };

}
