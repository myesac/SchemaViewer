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
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { FormPreview } from './FormPreview';
import { listEntries } from '../lib/sample-lists';
import { setAt } from '../lib/schema-edits';
import { typedPath } from '../lib/schema-paths';
import { parseJson, type Problem } from '../lib/validator';

// ── Component ──────────────────────────────────────────────
//
// @param listId - the list whose entries the schema describes; '' = the whole document
//
export function EntryForm({ schema, text, listId, problems, current, onChange }: { schema: unknown; text: string; listId: string; problems: Problem[]; current: boolean; onChange(text: string): void }) {

  const parsed = useMemo(() => parseJson(text), [text]);
  const valid = !parsed.errors.length || !text.trim();
  const entries = useMemo(() => (valid && listId ? listEntries(parsed.value, listId) : []), [parsed, valid, listId]);
  const [picked, setPicked] = useState('');
  const [onlyErrors, setOnlyErrors] = useState(false);
  const wrong = useMemo(() => new Set(problems.map((p) => p.entry)), [problems]);

  const keyOf = (path: string[]) => JSON.stringify(path);
  const at = Math.max(0, entries.findIndex((e) => keyOf(e.path) === picked));
  const entry = entries.at(at);
  const name = entry?.name;
  const own = useMemo(() => problems.filter((p) => p.entry === name).map((p) => ({ ...p, path: p.within ?? p.path })), [problems, name]);
  const filter = { current, onlyErrors, onOnlyErrors: setOnlyErrors };

  if (!entry) {

    return <FormPreview root={schema} value={parsed.value} valid={valid} problems={problems} {...filter} onChange={(v) => onChange(v === undefined ? '' : JSON.stringify(v, null, 2))} />;

  }

  const go = (i: number) => setPicked(keyOf(entries[(i + entries.length) % entries.length].path));

  return (
    <>
      <div className="entry-bar">
        <label>Entry
          <select value={at} onChange={(e) => go(Number(e.target.value))}>
            {entries.map((e, i) => <option key={i} value={i}>{e.name}{wrong.has(e.name) ? ' (has errors)' : ''}</option>)}
          </select>
        </label>
        <button className="icon" aria-label="Previous entry" title="Previous entry" onClick={() => go(at - 1)}><ChevronLeft size={14} /></button>
        <button className="icon" aria-label="Next entry" title="Next entry" onClick={() => go(at + 1)}><ChevronRight size={14} /></button>
        <span className="hint">{at + 1} of {entries.length}</span>
      </div>
      <FormPreview key={keyOf(entry.path)} root={schema} value={entry.value} valid problems={own} {...filter}
        onChange={(v) => {

          // Only this entry changes; the rest of the file keeps its layout.
          if (v !== undefined) {

            onChange(setAt(text, typedPath(parsed.value, entry.path), v));

          }

        }} />
    </>
  );

}
