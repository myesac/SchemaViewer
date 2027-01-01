// ----------------------------------------------------------------------------------
//  Name:    PageNote.tsx
//  Author:  Mark Casey
//
//  Purpose: A short note above each page: what it shows, what can be done there, and what comes out of
//           it. It is open until the user closes it, and comes back with the question mark at the top.
//
//  Exported API:
//   • usePageNotes()               → { has, isOpen, toggle }
//   • PageNote()                   → function
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { useState, type ReactNode } from 'react';
import type { Page } from '../hooks/use-layout';

// ── Constants ──────────────────────────────────────────────
const KEY = 'schema-explorer.notes.v1';

interface Note { see: ReactNode; can: ReactNode; end: ReactNode; words?: [string, string][] }

const NOTES: Partial<Record<Page, Note>> = {
  work: {
    see: 'A data file on the left and the schema it is checked against on the right. Mistakes are listed at the bottom.',
    can: 'Correct the data or the schema. Changes are checked while you type.',
    end: 'Save writes to your own file. Promote copies the schema to the Registry as a version that everyone can use.',
  },
  registry: {
    see: 'The schemas your team shares, with their versions, change requests and subscribers.',
    can: 'Choose something on the Map to see how far it is and what comes next. Use List to change versions, and Subscribers to say who hears about which schema.',
    end: 'Your changes are saved in catalog.json on your computer. Commit and push sends them to the team.',
    words: [['Draft', 'listed, but without a version'], ['Released', 'a version that can be used'], ['Deprecated', 'still works, but should not be used for anything new']],
  },
  candidates: {
    see: 'The change requests (SCRs) of one schema, in groups for the version they are meant for.',
    can: 'Ask for a change, decide on it, and give it a version. The app checks whether the schema of that version has it.',
    end: 'Each version has a clear list of what changes and who approved it. The release notes are made from that list.',
    words: [['Approved', 'the team said yes'], ['Applied (ticked)', 'the schema names the SCR, so the change is in it'], ['Landed', 'applied, and that version is released. “Update the status…” writes this in the files']],
  },
  airlines: {
    see: 'The steps to turn one file with many airlines into a file for each airline, with one schema for all of them.',
    can: 'Go through the steps one by one. Nothing is written before you confirm it.',
    end: 'A file for each airline and one schema that fits them all, released together as one version.',
  },
  files: {
    see: 'Your data files, and the schemas you can check them with.',
    can: 'Tick the files, choose a schema and start the check. Your files are not changed by it.',
    end: 'A list of what does not match and why, for each file and airline. You can correct it, export it or print a summary.',
  },
};

// ── State ──────────────────────────────────────────────────
function load(): string[] {

  try {

    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(saved) ? saved.filter((x) => typeof x === 'string') : [];

  } catch {

    return [];

  }

}

export function usePageNotes(page: Page) {

  const [closed, setClosed] = useState(load);

  const toggle = () => {

    const next = closed.includes(page) ? closed.filter((p) => p !== page) : [...closed, page];
    setClosed(next);

    try {

      localStorage.setItem(KEY, JSON.stringify(next));

    } catch { /* storage is full or blocked: it is just not remembered */ }

  };

  return { has: !!NOTES[page], isOpen: !!NOTES[page] && !closed.includes(page), toggle };

}

// ── Component ──────────────────────────────────────────────
export function PageNote({ page, onClose }: { page: Page; onClose(): void }) {

  const note = NOTES[page];

  if (!note) {

    return null;

  }

  return (
    <section className="page-note" id="page-note" aria-label="About this page">
      <div><h2>What you see</h2><p>{note.see}</p></div>
      <div><h2>What you can do</h2><p>{note.can}</p></div>
      <div><h2>What you end up with</h2><p>{note.end}</p></div>
      {note.words && <dl>{note.words.map(([word, text]) => <div key={word}><dt>{word}</dt><dd>{text}</dd></div>)}</dl>}
      <button onClick={onClose} title="You can open this again with the question mark at the top">Got it</button>
    </section>
  );

}
