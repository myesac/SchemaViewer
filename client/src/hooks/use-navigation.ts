// ----------------------------------------------------------------------------------
//  Name:    use-navigation.ts
//  Author:  Mark Casey
//
//  Purpose: Keeps the design view, the editors and the results pointing at the same place:
//           the selection, jumping to an error, a rule or a definition, and design edits.
//
//  Exported API:
//   • Navigation                   → type
//   • useNavigation()              → Navigation
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useCallback, useRef, useState } from 'react';
import type { Op } from '../components/DesignView';
import type { JsonEditorHandle } from '../components/JsonEditor';
import { decodePointer, findKey, keywordAt, nodeRange, pathAt, schemaPathRange, walk } from '../lib/json-paths';
import { idOf, nodeForPath, type Seg } from '../lib/schema-model';
import { findAnchorPath, typedPath } from '../lib/schema-paths';
import { parseJson, type Problem } from '../lib/validator';
import type { WorkspaceFile } from '../lib/workspace';
import type { Documents, Kind } from './use-documents';
import type { Layout } from './use-layout';
import type { Notify } from './use-messages';
import type { Schema } from './use-schema';
import type { Validation } from './use-validation';

// ── Types ──────────────────────────────────────────────────
export type Navigation = ReturnType<typeof useNavigation>;

interface Input {
  docs:   Documents;
  schema: Schema;
  check:  Validation;
  layout: Layout;
  files:  WorkspaceFile[];
  notify: Notify;
}

// ── Helpers ────────────────────────────────────────────────
// An editor in a panel that was hidden can only scroll once the panel has been drawn.
const DRAWN_MS = 30;
const afterShown = (run: () => void) => window.setTimeout(run, DRAWN_MS);

// ── Hook ───────────────────────────────────────────────────
export function useNavigation({ docs, schema, check, layout, files, notify }: Input) {

  const { value, index, tree, baseUri, syntaxOk } = schema;
  const text = docs.schema.text;
  const { dataProblems } = check.result;
  const editors = { schema: useRef<JsonEditorHandle>(null), data: useRef<JsonEditorHandle>(null) };
  const [selPath, setSelPath] = useState<Seg[]>([]);
  const [crumb, setCrumb] = useState<Seg[]>([]);            // where the cursor is in the schema
  const [renaming, setRenaming] = useState<string | null>(null);
  const [focusKw, setFocusKw] = useState<string>();         // the keyword the help is about
  const [currentError, setCurrentError] = useState<string>();
  const [formTarget, setFormTarget] = useState<Problem | null>(null);     // the error the form has to go to
  const selected = nodeForPath(index, selPath) ?? tree;

  // ── selection ───────────────────────────────────────────
  const rangeOfPath = (path: Seg[]) => {

    const t = parseJson(text).tree;

    if (!path.length) {

      return { offset: 0, length: 1 };

    }

    const segs = path.map(String);
    const key = findKey(t, segs.slice(0, -1), segs[segs.length - 1]);
    return key ? { offset: key.offset, length: key.length } : nodeRange(walk(t, segs).node);

  };

  const selectPath = (path: Seg[], focusCode = false) => {

    const r = rangeOfPath(path);
    const reveal = () => editors.schema.current?.reveal(r.offset, r.length, focusCode);
    setSelPath(path);

    if (focusCode) {

      layout.setPane('code'); afterShown(reveal);

    } else {

      window.setTimeout(reveal, 0);

    }

  };

  const goToRef = (ref: string) => {

    if (!ref.startsWith('#')) {

      const uri = URL.canParse(ref, baseUri) ? new URL(ref, baseUri).href : ref;
      const ext = check.externals[uri.split('#')[0]];
      const file = ext?.status === 'ok' && ext.path ? files.find((x) => x.path === ext.path) : undefined;

      if (file) {

        docs.openWsFile(file, 'schema');

      } else if (/^https?:/.test(uri)) {

        window.open(uri, '_blank', 'noopener');

      } else {

        notify(ext?.error ?? 'Cannot resolve this reference', 'err');

      }

      return;

    }

    if (ref !== '#' && !ref.startsWith('#/')) {

      const target = findAnchorPath(value, ref.slice(1));
      target ? selectPath(target) : notify(`Anchor ${ref} not found`, 'err'); return;

    }

    const path = typedPath(value, decodePointer(ref));

    if (nodeForPath(index, path)?.path.length !== path.length) {

      notify(`Cannot find ${ref}`, 'err'); return;

    }

    selectPath(path);

  };

  const onSchemaCursor = (offset: number) => {

    const path = pathAt(text, offset);
    // A cursor between two properties has an empty last step.
    setCrumb(path.filter((x) => x !== ''));
    const kw = keywordAt(text, offset, docs.draft);

    if (kw) {

      setFocusKw(kw);

    }

    const n = nodeForPath(index, path);

    if (n && n.id !== idOf(selPath)) {

      setSelPath(n.path);

    }

  };

  // ── design edits ────────────────────────────────────────
  const apply = (op: Op) => {

    if (!syntaxOk) {

      notify('Fix the JSON syntax errors before editing in the design view', 'err'); return;

    }

    const r = op(text, schema.parsed);

    if (!r) {

      return;

    }

    if (typeof r === 'string') {

      docs.setText('schema', r); return;

    }

    if ('error' in r) {

      notify(r.error, 'err'); return;

    }

    docs.setText('schema', r.text);

    if (r.select) {

      setSelPath(r.select);

      if (r.rename) {

        setRenaming(idOf(r.select));

      }

    }

  };

  const formTargetShown = useCallback(() => setFormTarget(null), []);

  // ── results ─────────────────────────────────────────────
  const revealSchema = (p: { offset: number; length: number }) => {

    layout.setPane('code');
    afterShown(() => editors.schema.current?.reveal(p.offset, p.length));

  };

  const revealData = (p: Problem) => {

    setCurrentError(p.id); layout.setTab('data'); layout.setDataOpen(true); layout.setPane('data');

    // The form stays in use, except for mistakes in the JSON itself: only a rule of a schema has a place in the form.
    if (layout.dataView === 'form' && p.schemaPath) {

      setFormTarget(p); return;

    }

    layout.setDataView('json');
    afterShown(() => editors.data.current?.reveal(p.offset, p.length));

  };

  const errorAt = dataProblems.findIndex((p) => p.id === currentError);

  const goToError = (step: 1 | -1) => {

    const n = dataProblems.length;

    if (n) {

      revealData(dataProblems[errorAt < 0 ? (step > 0 ? 0 : n - 1) : (errorAt + step + n) % n]);

    }

  };

  // From the form to the JSON, at the same error.
  const showJson = () => {

    const p = dataProblems[errorAt];
    layout.setDataView('json');

    if (p && layout.dataView === 'form') {

      afterShown(() => editors.data.current?.reveal(p.offset, p.length));

    }

  };

  const showRule = (p: Problem) => {

    setSelPath(typedPath(value, decodePointer(p.schemaPath).slice(0, -1)));
    revealSchema(schemaPathRange(parseJson(text).tree, p.schemaPath!));

    if (p.keyword) {

      setFocusKw(p.keyword);

    }

  };

  // Shows a panel and puts the cursor in it.
  const focusPanel = (kind: Kind) => {

    layout.setPane(kind === 'data' ? 'data' : 'code');

    if (kind === 'data') {

      layout.setDataOpen(true);

    }

    afterShown(() => editors[kind].current?.focus());

  };

  const openHelp = (kw?: string) => {

    layout.showSide('help');

    if (kw) {

      setFocusKw(kw);

    }

  };

  return {
    editors, selected, crumb, renaming, setRenaming, focusKw, currentError, errorAt, forgetError: () => setCurrentError(undefined),
    clearSelection: () => setSelPath([]), selectPath, goToRef, onSchemaCursor, apply, revealSchema, revealData, goToError, showJson, formTarget, formTargetShown, showRule, focusPanel, openHelp,
  };

}
