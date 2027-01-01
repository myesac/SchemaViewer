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
import { propertyNames } from '../lib/find-entries';
import { findSampleLists, listFor, withAlike } from '../lib/sample-lists';
import { groupProblems } from '../lib/problem-groups';
import { nodeForPath } from '../lib/schema-model';
import { typedPath } from '../lib/schema-paths';
import type { Session } from '../lib/session';
import { count } from '../lib/text';
import { createValidationClient, type Checked } from '../lib/validation-client';
import { parseJson, validateAll, type ValidationResult } from '../lib/validator';
import type { WorkspaceFile } from '../lib/workspace';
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
const SLOW_MS = 400;                   // a check this long is shown as being busy
const SETTLE_MS = 1000;               // before the results panel changes size

const NO_FILES: WorkspaceFile[] = [];
const PENDING: ValidationResult = { schemaProblems: [], dataProblems: [], schemaUsable: false, dataValid: null, dataErrors: 0, entries: null, loadingRefs: true };

// ── Hook ───────────────────────────────────────────────────
export function useValidation(initial: Session, docs: Documents, schema: Schema, folder: ReturnType<typeof useWorkspace>) {

  const { draft, chosenList } = docs;
  const schemaText = docs.schema.text, dataText = docs.data.text;
  const { value, parsed, syntaxOk, index, baseUri } = schema;
  const [{ result, of }, setChecked] = useState<{ result: ValidationResult; of: Checked | null }>(() => (initial.schemaText.length < SMALL_SCHEMA
    ? { result: validateAll(initial.schemaText, initial.dataText, initial.draft, undefined, undefined, initial.dataList), of: [initial.schemaText, initial.dataText, initial.draft, undefined, undefined, initial.dataList] }
    : { result: PENDING, of: null }));
  const validator = useMemo(() => createValidationClient((r, what) => setChecked({ result: r, of: what })), []);

  useEffect(() => () => validator.dispose(), [validator]);
  const externals = useExternals({ value: syntaxOk ? parsed : undefined, baseUri, docPath: docs.schema.path ?? docs.schema.outside?.path,
    ...(docs.schema.outside ? { workspace: docs.away, files: docs.away?.files ?? NO_FILES } : { workspace: folder.wsReady ? folder.workspace : null, files: folder.wsFiles }) });

  // The lists in the data, and the one being checked if this data has it.
  const settledData = useDeferredValue(dataText);
  const { plainLists, dataValue } = useMemo(() => {

    const d = parseJson(settledData);
    return d.errors.length ? { plainLists: [], dataValue: undefined } : { plainLists: findSampleLists(d.value), dataValue: d.value };

  }, [settledData]);
  // Only the names at the top of the schema matter here, and those seldom change while typing.
  const names = JSON.stringify(propertyNames(value));
  const { lists, listId } = useMemo(() => {

    const top = { properties: Object.fromEntries((JSON.parse(names) as string[]).map((k) => [k, true])) };
    const all = withAlike(top, dataValue, plainLists);
    return { lists: all, listId: listFor(chosenList, top, dataValue, all) };

  }, [names, dataValue, plainLists, chosenList]);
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

  // The result stays on screen while the next check runs, but it is not the answer for what is open
  // now. After a short edit that hardly shows; another document or a slow check has to say so.
  const current = !!of && of[0] === schemaText && of[1] === dataText && of[2] === draft && (of[5] ?? '') === (listId ?? '');
  const open = JSON.stringify([docs.schema.path, docs.schema.outside, docs.schema.name, docs.data.path, docs.data.name, listId ?? '']);
  const [answered, setAnswered] = useState(open);        // the documents of the last current result
  const [slow, setSlow] = useState(false);
  const checking = !current && (slow || answered !== open);

  useEffect(() => {

    if (current) {

      setAnswered(open); setSlow(false); return;

    }

    const t = window.setTimeout(() => setSlow(true), SLOW_MS);
    return () => window.clearTimeout(t);

  }, [current, open]);

  const groups = useMemo(() => groupProblems(result.dataProblems), [result.dataProblems]);
  const listName = list?.spread ? undefined : list?.label.replace(/^(Inner array|Each entry in): /, '').replace(/^Top-level array$/, 'the top-level array');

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
  const spokenNow = schema.none || !current ? '' : schemaErrors ? `Schema: ${count(schemaErrors, 'error')}` : result.dataErrors ? `Data: ${count(result.dataErrors, 'error')}`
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

  // Every error of the current result, also when there are more than are shown.
  const allProblems = async () => (result.dataErrors > result.dataProblems.length ? (await validator.listAll()).dataProblems : result.dataProblems);

  // The result of other data with the same schema, and for the same list.
  const checkOther = async (text: string) => {

    const r = await validator.listAll(text);

    if (r.dataProblems.some((p) => !p.schemaPath)) {

      throw new Error('This file is not valid JSON.');

    }

    if (!r.schemaUsable) {

      throw new Error('Fix the errors in the schema first.');

    }

    if (result.entries && !r.entries) {

      throw new Error(`This file does not have the list that is checked: ${listName ?? 'the entries'}.`);

    }

    return r.dataProblems;

  };

  return { result, allProblems, checkOther, current, checking, groups, listName, externals, lists, list, listId, marks, schemaErrors, schemaWarnings: result.schemaProblems.length - schemaErrors, compact, spoken };

}
