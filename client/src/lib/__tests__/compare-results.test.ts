// ----------------------------------------------------------------------------------
//  Name:    compare-results.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests what changed between two results.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { compareResults, groupRows, readExport, rowsOf } from '../compare-results';
import { resultsCsv } from '../results-csv';
import { findSampleLists } from '../sample-lists';
import { validateAll } from '../validator';

// ── Fixtures ───────────────────────────────────────────────
const schema = JSON.stringify({ type: 'object', required: ['region'], properties: { region: { type: 'string', maxLength: 6 }, log: { items: { required: ['by'] } } } });

const resultOf = (airlines: object) => {

  const text = JSON.stringify({ airlines }, null, 2);
  const list = findSampleLists({ airlines }).find((l) => l.label.endsWith('airlines'))!.id;
  const { dataProblems } = validateAll(schema, text, '2020-12', undefined, undefined, list);
  return { rows: rowsOf(dataProblems), csv: resultsCsv(dataProblems, text) };

};

const before = resultOf({ '=AL': {}, BAW: { region: 'Europe, West' }, KLM: { region: 'EU', log: [{}, { by: 'x' }] } });
const now = resultOf({ '=AL': {}, BAW: { region: 'EU' }, KLM: { region: 5, log: [{ by: 'y' }, {}, { by: 'x' }] } });
const brief = (rows: { entry: string; place: string }[]) => rows.map((r) => `${r.entry} ${r.place}`);

// ── Tests ──────────────────────────────────────────────────
describe('compareResults', () => {

  it('tells fixed, new and remaining errors apart, also when an item has moved', () => {

    const c = compareResults(before.rows, now.rows);
    expect([brief(c.fixed), brief(c.fresh), brief(c.same)]).toEqual([['BAW region'], ['KLM region'], ['=AL region', 'KLM log[1].by']]);
    expect(c.same[0].problem).toBeDefined();

  });

  it('counts the same error in several items', () => {

    const row = (place: string) => ({ entry: '', place, message: 'x' });
    const c = compareResults([row('a[0]'), row('a[1]'), row('a[2]')], [row('a[1]'), row('a[7]')]);
    expect([c.fixed.length, c.fresh.length, c.same.length]).toEqual([1, 0, 2]);

  });

  it('gives the same answer from an export, also as Excel writes it', () => {

    const strip = (rows: { entry: string; place: string; message: string }[]) => rows.map(({ entry, place, message }) => ({ entry, place, message }));
    expect(readExport(before.csv)).toEqual(strip(before.rows));
    const excel = 'Entry;Place;Problem;Value found;Line\r\nBAW;region;"Missing; or ""not""";;3\r\n;;;;\r\n';
    expect(readExport(excel)).toEqual([{ entry: 'BAW', place: 'region', message: 'Missing; or "not"' }]);

  });

  it('refuses another file', () => {

    expect(() => readExport('a,b\n1,2')).toThrow('Export CSV');
    expect(() => readExport('')).toThrow('Export CSV');
    expect(() => readExport('File,Entry,Place,Problem\na,b,c,d')).toThrow('several files');

  });

});

describe('groupRows', () => {

  it('puts the same error in different items together', () => {

    const row = (place: string) => ({ entry: 'A', place, message: 'x' });
    expect(groupRows([row('b'), row('a[0].c'), row('a[1].c')])).toMatchObject([{ where: 'a[].c', rows: [{}, {}] }, { where: 'b' }]);

  });

});
