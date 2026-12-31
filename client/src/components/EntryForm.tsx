// ----------------------------------------------------------------------------------
//  Name:    EntryForm.tsx
//  Author:  Mark Casey
//
//  Purpose: The data as a form: the whole document, or one entry at a time when the
//           schema describes the entries of a list.
//
//  Exported API:
//   • EntryForm()                  → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useEffect, useMemo, useRef, useState } from 'react';
import type { DataHistory } from '../hooks/use-data-history';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { FormPreview } from './FormPreview';
import { listEntries } from '../lib/sample-lists';
import { setAt } from '../lib/schema-edits';
import { typedPath } from '../lib/schema-paths';
import { parseJson, type Problem } from '../lib/validator';

// ── Helpers ────────────────────────────────────────────────
const keyOf = (path: string[]) => JSON.stringify(path);

// ── Component ──────────────────────────────────────────────
//
// @param listId       - the list whose entries the schema describes; '' = the whole document
// @param wrongEntries - the names of the entries with errors; problems may hold only the first errors
// @param target       - the error to go to; onTargetShown() says it is done
//
export function EntryForm({ schema, text, listId, problems, current, wrongEntries, target, onTargetShown, history }: {
  schema: unknown; text: string; listId: string; problems: Problem[]; current: boolean; wrongEntries: string[] | undefined;
  target: Problem | null; onTargetShown(): void; history: DataHistory;
}) {

  const { change: onChange, undo, redo } = history;
  const box = useRef<HTMLDivElement>(null);

  // Runs after every render, so the keys always see the current state.
  useEffect(() => {

    const onKey = (e: KeyboardEvent) => {

      const key = e.key.toLowerCase(), t = e.target as Element;
      const run = key === 'z' && !e.shiftKey ? undo : key === 'y' || key === 'z' ? redo : undefined;

      // After a field was removed nothing has the focus, but the form is still what is worked on.
      if ((key === 'z' || key === 'y') && (e.ctrlKey || e.metaKey) && !e.altKey && box.current?.offsetParent && (t === document.body || box.current.contains(t))) {

        // Also with nothing to undo here: the browser would undo in one field only.
        e.preventDefault(); run?.();

      }

    };

    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);

  });

  const parsed = useMemo(() => parseJson(text), [text]);
  const valid = !parsed.errors.length || !text.trim();
  const entries = useMemo(() => (valid && listId ? listEntries(parsed.value, listId) : []), [parsed, valid, listId]);
  const [picked, setPicked] = useState('');
  const [onlyErrors, setOnlyErrors] = useState(false);
  const wrong = useMemo(() => new Set(wrongEntries), [wrongEntries]);
  const at = Math.max(0, entries.findIndex((e) => keyOf(e.path) === picked));
  const entry = entries.at(at);
  const name = entry?.name;
  const own = useMemo(() => problems.filter((p) => p.entry === name), [problems, name]);
  const filter = { current, onlyErrors, onOnlyErrors: setOnlyErrors, target: target && target.entry === name ? target : null, onTargetShown, undo, redo };

  // An error in another entry: go to that entry first.
  useEffect(() => {

    if (!target || target.entry === name) {

      return;

    }

    const there = entries.find((e) => e.name === target.entry);
    there ? setPicked(keyOf(there.path)) : onTargetShown();

  }, [target, name, entries, onTargetShown]);

  if (!entry) {

    return <div className="form-wrap" ref={box}><FormPreview root={schema} value={parsed.value} valid={valid} problems={problems} {...filter} onChange={(v) => onChange(v === undefined ? '' : JSON.stringify(v, null, 2))} /></div>;

  }

  const go = (i: number) => setPicked(keyOf(entries[(i + entries.length) % entries.length].path));

  // The next entry with errors after this one, starting again at the top.
  const nextWrong = [...entries.slice(at + 1), ...entries.slice(0, at)].find((e) => wrong.has(e.name));
  const unlisted = wrong.has(entry.name) && !own.length;

  return (
    <div className="form-wrap" ref={box}>
      <div className="entry-bar">
        <label>Entry
          <select value={at} onChange={(e) => go(Number(e.target.value))}>
            {entries.map((e, i) => <option key={i} value={i}>{e.name}{wrong.has(e.name) ? ' (has errors)' : ''}</option>)}
          </select>
        </label>
        <button className="icon" aria-label="Previous entry" title="Previous entry" onClick={() => go(at - 1)}><ChevronLeft size={14} /></button>
        <button className="icon" aria-label="Next entry" title="Next entry" onClick={() => go(at + 1)}><ChevronRight size={14} /></button>
        <span className="hint">{at + 1} of {entries.length}</span>
        {wrong.size > 0 && <button className="small next-wrong" disabled={!nextWrong} title={`${wrong.size} of ${entries.length} entries have errors`}
          onClick={() => nextWrong && setPicked(keyOf(nextWrong.path))}>Next with errors <ChevronRight size={13} /></button>}
      </div>
      {unlisted && <div className="banner">This entry has errors, but only the first {problems.length} errors of the file are listed. Correct those first.</div>}
      <FormPreview key={keyOf(entry.path)} root={schema} value={entry.value} valid problems={own} {...filter}
        onChange={(v) => {

          // Only this entry changes; the rest of the file keeps its layout.
          if (v !== undefined) {

            onChange(setAt(text, typedPath(parsed.value, entry.path), v));

          }

        }} />
    </div>
  );

}
