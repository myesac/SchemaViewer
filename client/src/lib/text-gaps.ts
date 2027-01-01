// ----------------------------------------------------------------------------------
//  Name:    text-gaps.ts
//  Author:  Mark Casey
//
//  Purpose: What is still to write in a text that was made from a template: the words in <…>, and the
//           line that says it is a draft.
//
//  Exported API:
//   • Gap                          → interface
//   • gapsIn()                     → Gap[]
//   • gapParts()                   → string[]
//   • isWritten()                  → boolean
// ----------------------------------------------------------------------------------

// ── Types ──────────────────────────────────────────────────
export interface Gap {
  at:   number;                    // where it starts and ends in the text
  end:  number;
  part: string;                    // the heading it is under; '' = above the first one
}

// ── Constants ──────────────────────────────────────────────
const CODE = /^```[\s\S]*?^```|`[^`\n]*`/gm;
const GAP = /<(?!https?:|br\b|\w+_\w+>)[a-z][^<>\n]*>|^> Draft\b.*$/gim;
const TOP = 'the lines at the top';

// ── Functions ──────────────────────────────────────────────
// Code such as `def_<rest>`, and names such as <key_id>, are no gaps.
export function gapsIn(text: string): Gap[] {

  const plain = text.replace(CODE, (code) => ' '.repeat(code.length)), heads = [...plain.matchAll(/^## +/gm)].map((m) => m.index);
  const headAt = (at: number) => heads.filter((h) => h <= at).at(-1);

  return [...plain.matchAll(GAP)].map((m) => {

    const head = headAt(m.index), line = head === undefined ? '' : text.slice(head).split('\n', 1)[0];
    return { at: m.index, end: m.index + m[0].length, part: line.replace(/^## +/, '').split('(')[0].trim() };

  });

}

// The parts that have something to write, in order.
export const gapParts = (text: string) => [...new Set(gapsIn(text).map((g) => g.part || TOP))];

// Something is there, other than what the template asks to write.
export const isWritten = (text: string) => !!text && !/^<[^<>]+>$/.test(text);
