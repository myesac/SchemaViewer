// ----------------------------------------------------------------------------------
//  Name:    impact-compare.ts
//  Author:  Mark Casey
//
//  Purpose: Reads impact reports that were saved, and compares two of them: which causes of errors
//           are solved, which are new, and which definitions changed.
//
//  Exported API:
//   • reportNames()                → string[]
//   • SavedReport, readReport()    → interface, SavedReport | null
//   • withChanges()                → string
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { CAUSE_HEADS, DEFINITION_HEAD, listed, table } from './impact-report';
import { blocksOf } from './plain-markdown';
import { count } from './text';

// ── Types ──────────────────────────────────────────────────
interface Cause { message: string; where: string; errors: number }
interface Result { name: string; now: string; after: number; result: string }      // now: with the version it names

export interface SavedReport {
  date:   string;                      // when it was made, e.g. 2027-01-01
  print:  string;                      // of the schema; '' = not known
  causes: Cause[];
  cut:    boolean;                     // it has more causes than it lists
  each:   Result[];
}

// ── Constants ──────────────────────────────────────────────
const REPORT_FILE = /^impact-report.*\.md$/i;
const CHANGES = '## What changed since ';
const MAX_ROWS = 60;

// ── Reading ────────────────────────────────────────────────
// The impact reports among the files of a version, the newest first.
export const reportNames = (files: string[]): string[] =>
  files.filter((f) => REPORT_FILE.test(f)).sort((a, b) => b.replace(/\.md$/i, '').localeCompare(a.replace(/\.md$/i, ''), 'en', { numeric: true }));

const num = (text: string | undefined) => Number((text ?? '').replace(/,/g, '')) || 0;

//
// @returns null when it was not made by the app
//
export function readReport(text: string): SavedReport | null {

  const tables = blocksOf(text.replace(/\r\n/g, '\n')).flatMap((b) => (b.kind === 'table' ? [b.rows] : []));
  const each = tables.find(([head]) => head[0] === DEFINITION_HEAD[0] && head[1] === DEFINITION_HEAD[1]), causes = tables.find(([head]) => head.join() === CAUSE_HEADS.join());
  const date = /^Checked (\d{4}-\d\d-\d\d)/m.exec(text)?.[1];

  if (!each || !date) {

    return null;

  }

  return {
    date, print: /^The schema then: `([0-9a-f]+)`/m.exec(text)?.[1] ?? '', cut: /^And \d+ more causes?, in fewer/m.test(text),
    causes: (causes ?? []).slice(1).map((r) => ({ message: r[0], where: r[1], errors: num(r[3]) })),
    each: each.slice(1).map((r) => ({ name: r[0], now: `${r[1]} ${r[2]}`, after: num(r[3]), result: r[5] ?? '' })),
  };

}

// ── Comparing ──────────────────────────────────────────────
// By name. Two definitions or causes with the same name count as one.
function byName<T>(list: T[], name: (x: T) => string, add: (a: T, b: T) => T): Map<string, T> {

  const out = new Map<string, T>();
  list.forEach((x) => out.set(name(x), out.has(name(x)) ? add(out.get(name(x))!, x) : x));
  return out;

}

const pairs = <T>(a: Map<string, T>, b: Map<string, T>) => [...new Set([...a.keys(), ...b.keys()])].map((k) => [a.get(k), b.get(k)] as const);
const cell = (text: string) => text.replace(/\|/g, '\\|');
const figure = (n: number | undefined) => (n ?? 0).toLocaleString('en');

function changes(then: SavedReport, now: SavedReport, name: string): string {

  const causesOf = (r: SavedReport) => byName(r.causes, (c) => `${c.message}\n${c.where}`, (a, b) => ({ ...a, errors: a.errors + b.errors }));
  const eachOf = (r: SavedReport) => byName(r.each, (d) => d.name, (a, b) => ({ name: a.name, now: `${a.now}, ${b.now}`, after: a.after + b.after, result: a.result === b.result ? a.result : `${a.result}, ${b.result}` }));
  const kinds = ['New', 'More', 'Fewer', 'Solved'] as const;

  const causes = pairs(causesOf(then), causesOf(now)).filter(([a, b]) => a?.errors !== b?.errors)
    .map(([a, b]) => ({ c: (b ?? a)!, a: a?.errors, b: b?.errors, kind: !a ? 'New' : !b ? 'Solved' : b.errors > a.errors ? 'More' : 'Fewer' } as const))
    .sort((x, y) => kinds.indexOf(x.kind) - kinds.indexOf(y.kind) || (y.b ?? y.a ?? 0) - (x.b ?? x.a ?? 0));
  const of = (k: typeof kinds[number]) => causes.filter((c) => c.kind === k).length;

  const definitions = pairs(eachOf(then), eachOf(now)), both = definitions.filter(([a, b]) => a && b) as [Result, Result][];
  const moved = both.filter(([a, b]) => a.after !== b.after || a.result !== b.result);
  const gone = definitions.flatMap(([a, b]) => (b ? [] : [a!.name])), added = definitions.flatMap(([a, b]) => (a ? [] : [b!.name]));
  const edited = both.filter(([a, b]) => a.now !== b.now).map(([a]) => a.name);
  const total = (r: SavedReport) => figure(r.each.reduce((n, d) => n + d.after, 0));

  const facts = [
    `${total(then)} errors on ${then.date}, and ${total(now)} now.`,
    causes.length ? `Of the causes of new errors, ${of('Solved')} ${of('Solved') === 1 ? 'is' : 'are'} solved, ${of('New')} ${of('New') === 1 ? 'is' : 'are'} new, ${of('Fewer')} ${of('Fewer') === 1 ? 'has' : 'have'} fewer errors and ${of('More')} ${of('More') === 1 ? 'has' : 'have'} more.`
      : 'The causes of new errors are the same.',
    then.print && then.print === now.print ? `The schema is the same in both${causes.length || moved.length || gone.length || added.length ? ', so the difference comes from the data' : ''}.` : '',
    gone.length ? `Only in the earlier report: ${listed(gone)}.` : '',
    added.length ? `Only in this one: ${listed(added)}.` : '',
    edited.length ? `The data of ${count(edited.length, 'definition')} changed as well: ${listed(edited)}.` : '',
    then.cut || now.cut ? 'A report does not list every cause, so some can be missing here.' : '',
  ].filter(Boolean).join(' ');

  const more = (n: number, what: string) => (n > MAX_ROWS ? [`And ${count(n - MAX_ROWS, what)}.`] : []);

  return [
    `${CHANGES}${name}`,
    facts,
    ...(causes.length ? [table(['What is wrong', 'Where', 'Errors then', 'Errors now', 'Change'], causes.slice(0, MAX_ROWS).map((x) => [cell(x.c.message), cell(x.c.where), figure(x.a), figure(x.b), x.kind])), ...more(causes.length, 'more cause')] : []),
    ...(moved.length ? [table(['Definition', 'Errors then', 'Errors now', 'Result then', 'Result now'], moved.slice(0, MAX_ROWS).map(([a, b]) => [cell(a.name), figure(a.after), figure(b.after), a.result, b.result])), ...more(moved.length, 'more definition')] : []),
  ].join('\n\n');

}

//
// A report with what changed since an earlier one in it, in place of an earlier comparison.
// @param name - the file of the earlier report
// @throws when one of them was not made by the app
//
export function withChanges(report: string, earlier: string, name: string): string {

  const then = readReport(earlier), now = readReport(report);

  if (!then || !now) {

    throw new Error(`${then ? 'This report' : name} was not made by the app, so it cannot be compared.`);

  }

  // Every part starts with its heading.
  const parts = report.split(/^(?=## )/m).filter((p) => !p.startsWith(CHANGES));
  return [parts[0], `${changes(then, now, name)}\n\n`, ...parts.slice(1)].join('');

}
