// ----------------------------------------------------------------------------------
//  Name:    impact-report.ts
//  Author:  Mark Casey
//
//  Purpose: The impact report of a schema version as Markdown, which is shown, printed and saved: which
//           definitions stop being valid, why, and which change requests name what is wrong.
//
//  Exported API:
//   • Effect, effectOf()           → type, Effect
//   • requestsFor()                → Candidate[]
//   • ImpactFor, impactReport()    → interface, string
//   • CAUSE_HEADS, DEFINITION_HEAD → string[], the names of the columns
//   • listed(), table()            → string, for Markdown
//   • impactHtml()                 → string
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { askedIn, type Candidate } from './candidates';
import type { Checked, Impact, ImpactCause } from './impact';
import { relativeLink } from './md-links';
import { joinPath } from './places';
import { markdownHtml } from './plain-markdown';
import { esc, isoDay, pageHtml } from './print-page';
import { versionBefore } from './registry';
import { count } from './text';

// ── Types ──────────────────────────────────────────────────
export type Effect = 'stops' | 'worse' | 'already' | 'same' | 'starts';

export interface ImpactFor {
  impact:   Impact;
  title:    string;                    // of the schema
  version:  string;
  draft:    boolean;
  at:       number;
  print:    string;                    // of the schema, to see later whether it was changed
  data:     string;                    // the folder with the data
  skip:     string;                    // the airlines that were left out
  folder:   string;                    // the folder the report goes in; links start there
  requests: string;                    // the change candidates folder, in the same root folder
  items:    Candidate[];               // the change requests for the version
}

// ── Constants ──────────────────────────────────────────────
export const CAUSE_HEADS = ['What is wrong', 'Where', 'Definitions', 'Errors', 'Named in'];
export const DEFINITION_HEAD = ['Definition', 'Names version'];
const MAX_CAUSES = 60;
const MAX_NAMES = 3;
const MAX_REQUESTS = 3;
const ORDER: Effect[] = ['stops', 'worse', 'already', 'same', 'starts'];

const STYLE = `
ul { margin: 2mm 0 0; padding-left: 5mm; }
table { margin-top: 1mm; font-size: 9pt; }
code { font: 8.5pt/1.35 Consolas, monospace; }
p { margin-top: 1.5mm; }
th, td:last-child { white-space: nowrap; }
`;

// ── Effects ────────────────────────────────────────────────
export function effectOf(c: Checked): Effect {

  return !c.with ? 'already' : !c.before && c.after ? 'stops' : c.before && !c.after ? 'starts' : c.fresh ? 'worse' : 'same';

}

const inWords = (c: Checked) => ({
  stops: 'Stops being valid', worse: 'Gets new errors', same: c.after ? 'No new errors' : 'Stays valid', starts: 'Becomes valid', already: c.after ? 'On it already, with errors' : 'On it already, valid',
})[effectOf(c)];

// ── Change requests ────────────────────────────────────────
// Whether a text has a name, also as the start of one: `def_hero_carousel*`.
function names(text: string, name: string): boolean {

  return [...text.matchAll(/[a-z][\w-]*\*?/gi)].some(([word]) => (word.endsWith('*') ? word.length > 8 && name.startsWith(word.slice(0, -1)) : word === name));

}

//
// The change requests that name the property an error is about: those that ask for something with it, else
// those that name it anywhere. An everyday word such as "title" says nothing.
//
export function requestsFor({ message, where }: Pick<ImpactCause, 'message' | 'where'>, items: Candidate[]): Candidate[] {

  const quoted = [...message.matchAll(/"([^"]+)"/g)].map((m) => m[1]), inner = where.split(/[.[\]]+/).filter(Boolean).reverse();
  const name = [...quoted, ...inner].find((n) => /^[a-z][\w-]*[_-][\w-]*$/i.test(n) && !/^[a-z]{2}-[A-Z]{2}$/.test(n));

  if (!name) {

    return [];

  }

  const asks = items.filter((c) => names(`${c.title}\n${askedIn(c.text)}`, name));
  return (asks.length ? asks : items.filter((c) => names(c.text, name))).slice(0, MAX_REQUESTS);

}

// ── The report ─────────────────────────────────────────────
const cell = (text: string) => text.replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|');
// What is in quotes is a name or a value, so it is written as code.
const message = (text: string) => cell(text.replace(/"([^"`]+)"/g, '`$1`'));
export const table = (heads: string[], rows: string[][]) => [heads, heads.map(() => '---'), ...rows].map((r) => `| ${r.join(' | ')} |`).join('\n');

// The first few names.
export function listed(all: string[]): string {

  const some = all.slice(0, all.length > MAX_NAMES + 1 ? MAX_NAMES : all.length);
  return some.map(cell).join(', ') + (all.length > some.length ? ` and ${all.length - some.length} more` : '');

}

export function impactReport({ impact, title, version, draft, at, print, data, skip, folder, requests, items }: ImpactFor): string {

  const { checked, causes, releases, skipped, unread } = impact, total = checked.length;
  const by = (e: Effect) => checked.filter((c) => effectOf(c) === e), some = (list: Checked[]) => (list.length ? `: ${listed(list.map((c) => c.name))}` : '');
  const stops = by('stops'), worse = by('worse'), same = by('same'), starts = by('starts'), already = by('already');
  const other = checked.filter((c) => c.with && c.says !== c.with), before = versionBefore(other.map((c) => c.with), version) || other[0]?.with;
  const num = (n: number) => n.toLocaleString('en');

  const about = [
    `Checked ${isoDay(at)}: ${count(total, 'definition')} of ${count(new Set(checked.map((c) => c.airline)).size, 'airline')}, from the folder “${data}”.`,
    `Each was checked with the version it names, and with ${version}${draft ? ', which is a draft' : ''}. Nothing was converted, so what a conversion would solve counts as an error here.`,
    other.length ? `${count(other.length, 'definition')} ${other.length === 1 ? 'names' : 'name'} no version with a released schema, and ${other.length === 1 ? 'was' : 'were'} compared with ${before}.` : '',
    releases ? `${count(releases, 'published release')} ${releases === 1 ? 'is' : 'are'} left out, as they stay as they are.` : '',
    skipped ? `Also left out: ${cell(skip.trim())} (${count(skipped, 'definition')}).` : '',
    'Properties at the top that start with “_” are not part of a definition, and do not count.',
    unread.length ? `Could not be read: ${listed(unread)}.` : '',
  ].filter(Boolean).join(' ');

  const short = [
    stops.length ? `- **${stops.length} of ${total} would stop being valid**${some(stops)}` : '- None goes from valid to invalid',
    worse.length && `- **${worse.length} of ${total} ${worse.length === 1 ? 'has' : 'have'} errors already, and ${worse.length === 1 ? 'gets' : 'get'} new ones**`,
    same.length && `- ${same.length} ${same.length === 1 ? 'gets' : 'get'} no new errors`,
    starts.length && `- ${starts.length} would become valid${some(starts)}`,
    already.length && `- ${already.length} ${already.length === 1 ? 'is' : 'are'} on ${version} already, ${already.filter((c) => c.after).length} of them with errors`,
  ].filter(Boolean).join('\n');

  const link = (c: Candidate) => `[${c.id}](${relativeLink(`${folder}/x`, joinPath(requests, c.folder, c.file))})`;
  const why = causes.slice(0, MAX_CAUSES).map((c) => [message(c.message), c.where && `\`${cell(c.where)}\``, c.names.length > MAX_NAMES ? num(c.names.length) : listed(c.names), num(c.errors), requestsFor(c, items).map(link).join(', ') || '–']);
  const each = [...checked].sort((a, b) => ORDER.indexOf(effectOf(a)) - ORDER.indexOf(effectOf(b)) || b.fresh - a.fresh || a.name.localeCompare(b.name))
    .map((c) => [cell(c.name), c.says || '–', c.with ? num(c.before) : '–', num(c.after), c.with ? num(c.fresh) : '–', inWords(c)]);

  return `${[
    `# ${title} ${version} — impact on the definitions`,
    about,
    '**In short:**',
    short,
    ...(why.length ? [
      '## What causes the new errors',
      table(CAUSE_HEADS, why),
      ...(causes.length > MAX_CAUSES ? [`And ${count(causes.length - MAX_CAUSES, 'more cause')}, in fewer definitions.`] : []),
      '“Named in” lists the change requests whose text has the name of the property.',
    ] : []),
    '## Each definition',
    table([...DEFINITION_HEAD, 'Errors now', `Errors with ${version}`, 'New', 'Result'], each),
    `The schema then: \`${print}\`. The app uses this to see whether the schema was changed after this report.`,
  ].join('\n\n')}\n`;

}

// The same report as a page to print.
export function impactHtml(name: string, report: string): string {

  // Every second part is a heading.
  return pageHtml(name, STYLE, report.split(/^(#{1,2} .+)$/m).map((part, i) => (i % 2 ? part.startsWith('## ') ? `<h2>${esc(part.slice(3))}</h2>` : `<h1>${esc(part.slice(2))}</h1>` : markdownHtml(part))));

}
