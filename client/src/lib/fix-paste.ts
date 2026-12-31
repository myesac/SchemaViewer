// ----------------------------------------------------------------------------------
//  Name:    fix-paste.ts
//  Author:  Mark Casey
//
//  Purpose: Fills the table that corrects a cause with values copied from a spreadsheet, by airline code.
//
//  Exported API:
//   • Pasted                       → interface
//   • readPaste()                  → Pasted
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { cells } from './cells';
import type { Fix, FixInput } from './fix-all';

// ── Types ──────────────────────────────────────────────────
export interface Pasted {
  values:  Map<number, string>;        // by row of the table, as they would be typed
  unknown: string[];                   // codes that are not in the table
  twice:   string[];                   // codes with two different values, which are not used
  unfit:   string[];                   // codes with a value that is not one of the choices
}

// ── Constants ──────────────────────────────────────────────
const CODE_HEAD = /icao|airline|code|entry|name|file/i;

const same = (s: string) => s.trim().toLowerCase();

// ── Reading ────────────────────────────────────────────────
// The value as it would be typed; undefined when it is not one of the choices.
function typedAs(cell: string, input: FixInput): string | undefined {

  if (input.kind !== 'choice') {

    return cell.trim();

  }

  const o = input.options.find((x) => same(typeof x === 'string' ? x : JSON.stringify(x)) === same(cell));
  return o === undefined ? undefined : JSON.stringify(o);

}

//
// @param text - at least two columns: the airline code and the value, in any order
// @throws when the columns cannot be told apart, with what to do
//
export function readPaste(text: string, { rows, what, input }: Fix): Pasted {

  const table = cells(text, ['\t', ';'].find((s) => text.includes(s)) ?? ',');
  const width = Math.max(0, ...table.map((r) => r.length));

  if (width < 2) {

    throw new Error('Copy at least two columns: the airline code and the new value.');

  }

  const byCode = new Map<string, number[]>();
  rows.forEach((r, i) => new Set(r.codes.map(same)).forEach((c) => byCode.set(c, [...(byCode.get(c) ?? []), i])));

  const found = Array.from({ length: width }, (_, c) => table.filter((r) => byCode.has(same(r[c] ?? ''))).length);
  const codeAt = found.indexOf(Math.max(...found));

  if (!found[codeAt]) {

    throw new Error('None of the airline codes in the table were found. Copy the column with the codes too.');

  }

  const [first] = table, named = first.findIndex((h, c) => c !== codeAt && same(h) === same(what));
  const valueAt = named >= 0 ? named : width === 2 ? 1 - codeAt : -1;

  if (valueAt < 0) {

    throw new Error(`Copy only the airline code and the new value, or include a heading “${what}” above the values.`);

  }

  const hasHead = !byCode.has(same(first[codeAt] ?? '')) && (named >= 0 || CODE_HEAD.test(first[codeAt] ?? ''));
  const given = new Map<string, { code: string; cells: Set<string> }>();

  for (const r of table.slice(hasHead ? 1 : 0)) {

    const code = (r[codeAt] ?? '').trim(), value = (r[valueAt] ?? '').trim();

    if (code && value) {

      const g = given.get(same(code)) ?? { code, cells: new Set() };
      g.cells.add(value); given.set(same(code), g);

    }

  }

  const out: Pasted = { values: new Map(), unknown: [], twice: [], unfit: [] };

  for (const [key, { code, cells: [cell, other] }] of [...given].map(([k, g]) => [k, { code: g.code, cells: [...g.cells] }] as const)) {

    const at = byCode.get(key), value = typedAs(cell, input);

    if (!at) {

      out.unknown.push(code);

    } else if (other !== undefined) {

      out.twice.push(code);

    } else if (value === undefined) {

      out.unfit.push(code);

    } else {

      at.forEach((i) => out.values.set(i, value));

    }

  }

  return out;

}
