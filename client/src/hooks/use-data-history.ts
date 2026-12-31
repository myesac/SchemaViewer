// ----------------------------------------------------------------------------------
//  Name:    use-data-history.ts
//  Author:  Mark Casey
//
//  Purpose: Changes the data on behalf of the form, so that it can be undone there. The history
//           ends when the data is changed in any other way, such as by opening another file.
//
//  Exported API:
//   • DataHistory                  → type
//   • useDataHistory()             → { change, undo, redo }
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useRef, useState } from 'react';
import { emptyHistory, record, redo, undo, type History } from '../lib/edit-history';
import { plain } from '../lib/text';

export type DataHistory = ReturnType<typeof useDataHistory>;

// Typing in one field without a longer pause is undone in one go.
const PAUSE_MS = 1000;

// ── Hook ───────────────────────────────────────────────────
//
// @returns undo and redo are undefined when there is nothing to undo or redo
//
export function useDataHistory(text: string, setText: (text: string) => void) {

  const [kept, setKept] = useState<History>(() => emptyHistory(text));
  const typed = useRef<{ field: Element | null; at: number }>({ field: null, at: 0 });
  const history = kept.text === text ? kept : emptyHistory(text);

  const show = (h: History) => {

    setKept(h); setText(h.text);

  };

  const change = (next: string) => {

    const field = document.activeElement, at = performance.now();
    const typing = field instanceof HTMLTextAreaElement || (field instanceof HTMLInputElement && field.type !== 'checkbox');
    const more = typing && typed.current.field === field && at - typed.current.at < PAUSE_MS;
    typed.current = { field: typing ? field : null, at };
    show(record(history, plain(next), more));

  };

  const step = (go: typeof undo) => () => {

    typed.current.field = null;
    show(go(history) ?? history);

  };

  return { change, undo: history.past.length ? step(undo) : undefined, redo: history.future.length ? step(redo) : undefined };

}
