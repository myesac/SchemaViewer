// ----------------------------------------------------------------------------------
//  Name:    release-notes.ts
//  Author:  Mark Casey
//
//  Purpose: A draft of the release notes of a schema version, made from its change requests. It has
//           the parts that the notes of earlier versions have, with one line for each request and a link
//           to it. Nothing is made up: a person completes the rest.
//
//  Exported API:
//   • NOTES_FILE                   → string
//   • NotesFor                     → interface
//   • releaseNotes()               → string
//   • titleOf()                    → string
//   • releasedAs()                 → what the catalog says about a released version, for the notes
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { isBreaking } from './candidate-files';
import { sectionOf, type Candidate } from './candidates';
import { relativeLink } from './md-links';
import { joinPath } from './places';
import { versionBefore, type Catalog } from './registry';
import { isWritten } from './text-gaps';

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
  items:    Candidate[];           // the requests that are in the schema
}

// ── Constants ──────────────────────────────────────────────
export const NOTES_FILE = 'RELEASE-NOTES.md';

// ── The release ────────────────────────────────────────────
// What the schema in a folder is called, for people.
export const titleOf = (catalog: Catalog | undefined, folder: string) => catalog?.schemas.find((s) => s.versions.some((v) => v.source_path?.startsWith(`${folder}/`)))?.title || 'Schema';

//
// For notes that are written after the release. What the catalog does not say stays to be written.
// @param folder - the folder with the released schemas, as the catalog writes it
// @param all    - the versions that are released
//
export function releasedAs(catalog: Catalog, folder: string, version: string, all: string[]): Pick<NotesFor, 'title' | 'version' | 'previous' | 'released' | 'breaking' | 'url'> {

  const s = catalog.schemas.find((x) => x.versions.some((v) => v.version === version && v.source_path?.startsWith(`${joinPath(folder, version)}/`))), v = s?.versions.find((x) => x.version === version);
  return {
    title: s?.title || titleOf(catalog, folder), version, previous: versionBefore(s?.versions.map((x) => x.version) ?? all, version),
    released: v?.released || '<the date, like 2027-01-31>', breaking: v?.breaking ?? version.endsWith('.0.0'), url: v?.url ?? '',
  };

}

// ── The notes ──────────────────────────────────────────────
export function releaseNotes({ title, version, previous, released, breaking, url, path, catalog, folder, items }: NotesFor): string {

  const news = (list: Candidate[]) => list.map((c) => `- **${c.title}** ([${c.id}](${relativeLink(path, joinPath(folder, c.folder, c.file))}))`).join('\n');
  const big = items.filter(isBreaking), small = items.filter((c) => !isBreaking(c));
  const mapped = items.some((c) => isWritten(sectionOf(c.text, 'upgrade / down-mapping')));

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
    ...(mapped ? [`## Updating your code${previous && ` (${previous} → ${version})`}`, 'How existing data is converted, and back, is under “Upgrade / down-mapping” in the changes above.'] : []),
    '## Where to find more',
    `- Each change, with the reasoning: [\`${joinPath(folder, version)}\`](${relativeLink(path, joinPath(folder, version))}/)`,
  ].join('\n\n')}\n`;

}
