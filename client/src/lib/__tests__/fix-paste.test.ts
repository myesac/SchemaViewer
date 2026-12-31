// ----------------------------------------------------------------------------------
//  Name:    fix-paste.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests filling the corrections from a spreadsheet.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import type { Fix, FixInput } from '../fix-all';
import { readPaste } from '../fix-paste';

// ── Fixtures ───────────────────────────────────────────────
const row = (...codes: string[]) => ({ place: `/${codes[0]}`, name: codes[0], codes, now: undefined });
const fix = (input: FixInput = { kind: 'text' }): Fix => ({ remove: false, what: 'icaoCode', input, suggest: '', rows: [row('AAL'), row('BAW'), row('KLM › R1', 'KLM'), row('KLM › R2', 'KLM')] });

const read = (text: string, input?: FixInput) => {

  const p = readPaste(text, fix(input));
  return { ...p, values: Object.fromEntries(p.values) };

};

// ── Tests ──────────────────────────────────────────────────
describe('readPaste', () => {

  it('matches by airline code, in any order and with or without headings', () => {

    expect(read('BAW\tb\r\naal\ta\r\nXXX\tx\r\n')).toEqual({ values: { 0: 'a', 1: 'b' }, unknown: ['XXX'], twice: [], unfit: [] });
    expect(read('Value\tICAO\nk\tKLM\n\tAAL')).toEqual({ values: { 2: 'k', 3: 'k' }, unknown: [], twice: [], unfit: [] });

  });

  it('finds the column by its heading when there are more', () => {

    expect(read('Airline\tCity\tICAOCODE\nAAL\tDallas\ta').values).toEqual({ 0: 'a' });
    expect(() => read('AAL\tDallas\ta')).toThrow('heading “icaoCode”');

  });

  it('leaves out a code with two values, but not one that is repeated', () => {

    expect(read('AAL\ta\nAAL\tb\nBAW\tb\nBAW\tb')).toMatchObject({ values: { 1: 'b' }, twice: ['AAL'] });

  });

  it('takes only values the schema allows when there is a choice', () => {

    const input: FixInput = { kind: 'choice', options: ['EU', true, null] };
    expect(read('AAL\teu\nBAW\tTRUE\nKLM\tAsia', input)).toMatchObject({ values: { 0: '"EU"', 1: 'true' }, unfit: ['KLM'] });

  });

  it('keeps quotes and line breaks in a cell', () => {

    expect(read('AAL\t5" x\nBAW\t"one\n""two"""').values).toEqual({ 0: '5" x', 1: 'one\n"two"' });

  });

  it('says what to copy when it cannot be used', () => {

    expect(() => read('')).toThrow('two columns');
    expect(() => read('AAL\nBAW')).toThrow('two columns');
    expect(() => read('XXX\ta')).toThrow('None of the airline codes');

  });

});
