// ----------------------------------------------------------------------------------
//  Name:    release-notes.ts
//  Author:  Mark Casey
//
//  Purpose: A draft of the release notes of a schema version, made from its change requests. It has
//           the parts that the notes of earlier versions have. Nothing is made up: every sentence
//           comes from a request or from the Promote window, and a person completes the rest.
//
//  Exported API:
//   • NOTES_FILE                   → string
//   • NotesFor                     → interface
//   • releaseNotes()               → string
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { isBreaking } from './candidate-files';
import { tableOf } from './candidate-index';
import { askedIn, sectionOf, type Candidate } from './candidates';
import { relativeLink, relink } from './md-links';
import { joinPath } from './places';

// ── Types ──────────────────────────────────────────────────
export interface NotesFor {
  title:    string;                // of the schema
  version:  string;
  previous: string;                // the version before; '' = this is the first one
  released: string;                // yyyy-mm-dd
  breaking: boolean;
  url:      string;                // '' = not known
  path:     string;                // where the notes go; all paths are in the root folder
  catalog:  string;
  folder:   string;                // the change candidates folder
  index:    string;                // the text of its index; '' = there is none
  items:    Candidate[];           // the requests that are in the schema
}

// ── Constants ──────────────────────────────────────────────
export const NOTES_FILE = 'RELEASE-NOTES.md';

// ── Texts ──────────────────────────────────────────────────
// The first paragraph, with what follows a line ending in ":", such as a list or an example.
function firstPart(text: string): string {

  const block = (t: string) => (/^```[\s\S]*?^```.*$/m.exec(t.startsWith('```') ? t : '') ?? /^[\s\S]*?(?=\n\s*\n|$(?![\s\S]))/.exec(t))![0].trim();
  const first = block(text.trim());
  return first.endsWith(':') ? `${first}\n\n${block(text.trim().slice(first.length).trim())}`.trim() : first;

}

// Words in <…> that the template asks to replace are no text yet.
const isWritten = (text: string) => !!text && !/^<[^<>]+>$/.test(text);

// ── The notes ──────────────────────────────────────────────
export function releaseNotes({ title, version, previous, released, breaking, url, path, catalog, folder, index, items }: NotesFor): string {

  const at = (c: Candidate) => joinPath(folder, c.folder, c.file);
  const own = (c: Candidate, text: string) => relink(text, at(c), path);          // its links, from here
  const indented = (text: string) => text.replace(/\n(?=.)/g, '\n  ');

  const news = (list: Candidate[]) => list.map((c) => {

    const asked = firstPart(askedIn(c.text));
    const apart = /^(?:[-*] |\d+\. |\||```)/.test(asked) ? '\n\n  ' : ' ';          // a list cannot go on behind the title
    return `- **${c.title} (${c.id}).**${isWritten(asked) ? apart + indented(own(c, asked)) : ''}`;

  }).join('\n');

  const big = items.filter(isBreaking), small = items.filter((c) => !isBreaking(c));
  const upgrades = items.flatMap((c) => {

    const text = sectionOf(c.text, 'upgrade / down-mapping');
    return isWritten(text) ? [`### ${c.title} (${c.id})\n\n${own(c, text)}`] : [];

  });

  const ids = new Set(items.map((c) => c.id)), indexPath = joinPath(folder, 'README.md');
  const rows = tableOf(index, version).filter((l, i) => i < 2 || ids.has(/SCR-\d+/i.exec(l)?.[0].toUpperCase() ?? '')).map((l) => relink(l, indexPath, path));

  return `${[
    `# ${title} ${version} — release notes`,
    '> Draft, made from the change requests. Complete it, and then remove this line.',
    [
      `- **Published:** ${released} (\`${catalog}\`)`,
      previous && `- **Previous version:** ${previous}`,
      `- **Compatibility:** ${breaking ? '**breaking.** Existing data may stop being valid.' : '**non-breaking.**'}`,
      url && `- **Schema URL:** \`${url}\``,
    ].filter(Boolean).join('\n'),
    '## What consumers must do',
    '<what every consumer has to do, and by when>',
    '## What\'s new',
    ...(big.length && small.length ? ['### Breaking changes', news(big), '### Other changes', news(small)] : [news(items)]),
    ...(upgrades.length ? [`## Updating your code${previous && ` (${previous} → ${version})`}`, ...upgrades] : []),
    ...(rows.length > 2 ? [`## ${version}`, rows.join('\n')] : []),
    '## Where to find more',
    `- Each change, with the reasoning: [\`${joinPath(folder, version)}\`](${relativeLink(path, joinPath(folder, version))}/)`,
  ].join('\n\n')}\n`;

}
