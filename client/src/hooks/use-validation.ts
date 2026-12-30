// ----------------------------------------------------------------------------------
//  Name:    use-validation.ts
//  Author:  Mark Casey
//
//  Purpose: Keeps the validation result up to date with the two documents, and works out
//           which list in the data the schema describes.
//
//  Exported API:
//   • Validation                   → type
//   • useValidation()              → Validation
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { decodePointer } from '../lib/json-paths';
import { configureJson } from '../lib/monaco';
import { findSampleLists, guessList } from '../lib/sample-lists';
import { nodeForPath } from '../lib/schema-model';
import { typedPath } from '../lib/schema-paths';
import type { Session } from '../lib/session';
import { count } from '../lib/text';
import { createValidationClient } from '../lib/validation-client';
import { parseJson, validateAll, type ValidationResult } from '../lib/validator';
import type { Documents } from './use-documents';
import { useExternals } from './use-externals';
import type { Schema } from './use-schema';
import type { useWorkspace } from './use-workspace';

// ── Types ──────────────────────────────────────────────────
export type Validation = ReturnType<typeof useValidation>;

// ── Constants ──────────────────────────────────────────────
// Small schemas are checked at once; a larger one waits for the worker rather than block start-up.
const SMALL_SCHEMA = 50_000;
const CHECK_AFTER_MS = 150;           // after the last key press
const SETTLE_MS = 1000;               // before the results panel changes size

const PENDING: ValidationResult = { schemaProblems: [], dataProblems: [], schemaUsable: false, dataValid: null, dataErrors: 0, entries: null, loadingRefs: true };

// ── Hook ───────────────────────────────────────────────────
export function useValidation(initial: Session, docs: Documents, schema: Schema, folder: ReturnType<typeof useWorkspace>) {

  const { draft, chosenList } = docs;
  const schemaText = docs.schema.text, dataText = docs.data.text;
  const { value, parsed, syntaxOk, index, baseUri } = schema;
  const [result, setResult] = useState<ValidationResult>(() => (initial.schemaText.length < SMALL_SCHEMA
    ? validateAll(initial.schemaText, initial.dataText, initial.draft, undefined, undefined, initial.dataList) : PENDING));
  const validator = useMemo(() => createValidationClient(setResult), []);

  useEffect(() => () => validator.dispose(), [validator]);
  const externals = useExternals({ value: syntaxOk ? parsed : undefined, baseUri, workspace: folder.wsReady ? folder.workspace : null, files: folder.wsFiles, docPath: docs.schema.path });

  // The lists in the data, and the one being checked if this data has it.
  const settledData = useDeferredValue(dataText);
  const { lists, dataValue } = useMemo(() => {

    const d = parseJson(settledData);
    return { lists: d.errors.length ? [] : findSampleLists(d.value), dataValue: d.value };

  }, [settledData]);
  const listId = useMemo(() => chosenList ?? guessList(value, dataValue, lists), [chosenList, value, dataValue, lists]);
  const list = lists.find((l) => l.id === listId);
  // Suggestions in the Data panel need a schema for the whole document.
  const hints = syntaxOk && !list ? parsed : null;

  useEffect(() => {

    // Validation runs in a worker; configuring Monaco's schema is cheap.
    const t = setTimeout(() => {

      validator.validate(schemaText, dataText, draft, externals, baseUri, listId);
      configureJson(draft, hints);

    }, CHECK_AFTER_MS);
    return () => clearTimeout(t);

  }, [validator, schemaText, dataText, draft, externals, baseUri, listId, hints]);

  // Problems mapped onto tree nodes, so the design view can flag them.
  const marks = useMemo(() => {

    const m = new Map<string, 'error' | 'warning'>();

    const mark = (segs: string[], sev: 'error' | 'warning') => {

      const n = nodeForPath(index, typedPath(value, segs));

      if (n && m.get(n.id) !== 'error') {

        m.set(n.id, sev);

      }

    };

    for (const p of result.schemaProblems) {

      mark(decodePointer(p.path), p.severity);

    }

    for (const p of result.dataProblems) {

      if (p.schemaPath) {

        mark(decodePointer(p.schemaPath).slice(0, -1), 'error');

      }

    }

    return m;

  }, [result, index, value]);

  const schemaErrors = result.schemaProblems.filter((p) => p.severity === 'error').length;
  const spokenNow = schema.none ? '' : schemaErrors ? `Schema: ${count(schemaErrors, 'error')}` : result.dataErrors ? `Data: ${count(result.dataErrors, 'error')}`
    : result.dataValid ? 'The data is valid' : 'The schema is valid';

  // The results panel shrinks to one line when there is nothing to list. Waiting a moment keeps
  // the layout still while typing passes through invalid JSON.
  const clean = result.schemaProblems.length === 0 && result.dataProblems.length === 0;
  const [compact, setCompact] = useState(clean);
  const [spoken, setSpoken] = useState('');         // the result, for screen readers

  useEffect(() => {

    const t = window.setTimeout(() => {

      setCompact(clean); setSpoken(spokenNow);

    }, SETTLE_MS);
    return () => window.clearTimeout(t);

  }, [clean, result, spokenNow]);

  return { result, externals, lists, list, listId, marks, schemaErrors, schemaWarnings: result.schemaProblems.length - schemaErrors, compact, spoken };

}
