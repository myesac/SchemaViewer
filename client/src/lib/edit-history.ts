// ----------------------------------------------------------------------------------
//  Name:    edit-history.ts
//  Author:  Mark Casey
//
//  Purpose: Undo and redo for a text that is changed by the form. Holds only what changed, as
//           the text itself can be large.
//
//  Exported API:
//   • History                      → interface
//   • emptyHistory()               → History
//   • record()                     → History
//   • undo(), redo()               → History | null
// ----------------------------------------------------------------------------------

// ── Types ──────────────────────────────────────────────────
interface Change { at: number; removed: string; added: string }

export interface History {
  text:   string;                      // the text the history belongs to
  past:   Change[];
  future: Change[];
}

const MAX_STEPS = 200;

// ── Changes ────────────────────────────────────────────────
// The one part that differs between two texts.
function changeOf(old: string, text: string): Change {

  const most = Math.min(old.length, text.length);
  let a = 0, b = 0;

  while (a < most && old[a] === text[a]) {

    a++;

  }

  while (b < most - a && old[old.length - 1 - b] === text[text.length - 1 - b]) {

    b++;

  }

  return { at: a, removed: old.slice(a, old.length - b), added: text.slice(a, text.length - b) };

}

const apply = (text: string, c: Change) => text.slice(0, c.at) + c.added + text.slice(c.at + c.removed.length);
const revert = (text: string, c: Change) => text.slice(0, c.at) + c.removed + text.slice(c.at + c.added.length);

// ── History ────────────────────────────────────────────────
export const emptyHistory = (text: string): History => ({ text, past: [], future: [] });

//
// @param more - goes on with the last change, such as the next letter of a word: undone in one go
//
export function record(h: History, text: string, more = false): History {

  if (text === h.text) {

    return h;

  }

  const last = more && !h.future.length ? h.past.at(-1) : undefined;
  const change = changeOf(last ? revert(h.text, last) : h.text, text);
  return { text, past: [...(last ? h.past.slice(0, -1) : h.past), change].slice(-MAX_STEPS), future: [] };

}

//
// @returns {History | null} - null when there is nothing to undo
//
export function undo(h: History): History | null {

  const c = h.past.at(-1);
  return c ? { text: revert(h.text, c), past: h.past.slice(0, -1), future: [...h.future, c] } : null;

}

export function redo(h: History): History | null {

  const c = h.future.at(-1);
  return c ? { text: apply(h.text, c), past: [...h.past, c], future: h.future.slice(0, -1) } : null;

}
