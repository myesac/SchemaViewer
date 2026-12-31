// ----------------------------------------------------------------------------------
//  Name:    compare-results.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests what changed between two results.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { compareResults, groupRows, readExport, rowsOf } from '../compare-results';
import { exportedErrors, resultsJson } from '../results-json';
import { findSampleLists } from '../sample-lists';
import { validateAll } from '../validator';

// ── Fixtures ───────────────────────────────────────────────
const schema = JSON.stringify({ type: 'object', required: ['region'], properties: { region: { type: 'string', maxLength: 6 }, log: { items: { required: ['by'] } } } });

const resultOf = (airlines: object) => {

  const text = JSON.stringify({ airlines }, null, 2);
  const list = findSampleLists({ airlines }).find((l) => l.label.endsWith('airlines'))!.id;
  const { dataProblems } = validateAll(schema, text, '2020-12', undefined, undefined, list);
  return { rows: rowsOf(dataProblems), errors: exportedErrors(dataProblems, text) };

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

  it('gives the same answer from an export', () => {

    const strip = before.rows.map(({ entry, place, message }) => ({ entry, place, message }));
    const rows = readExport(resultsJson([{ file: 'old name.json', errors: before.errors }], 'x'), 'data.json');
    expect(rows).toEqual(strip);
    expect(brief(compareResults(rows, now.rows).fixed)).toEqual(['BAW region']);

  });

  it('finds the open data in an export of several files, by its path or its name', () => {

    const part = (file: string) => ({ file, errors: [{ place: file, problem: 'x', line: 1 }] });
    const text = resultsJson([part('a/one.json'), part('b/one.json'), part('b/two.json')], 'x');
    expect(readExport(text, 'b/one.json')[0].place).toBe('b/one.json');
    expect(readExport(text, 'two.json')[0].place).toBe('b/two.json');
    expect(() => readExport(text, 'c/one.json')).toThrow('one.json is not one of them');
    expect(() => readExport(text, '')).toThrow('no file name');

  });

  it('refuses another file', () => {

    for (const text of ['Entry,Place,Problem\na,b,c', '', 'null', '[]', '{"files":[]}', '{"format":"viasat-schema-hub/errors","version":1,"files":[{}]}']) {

      expect(() => readExport(text, 'a.json')).toThrow('Export, as JSON');

    }

    expect(() => readExport('{"format":"viasat-schema-hub/errors","version":2,"files":[]}', 'a.json')).toThrow('newer version');

  });

});

describe('groupRows', () => {

  it('puts the same error in different items together', () => {

    const row = (place: string) => ({ entry: 'A', place, message: 'x' });
    expect(groupRows([row('b'), row('a[0].c'), row('a[1].c')])).toMatchObject([{ where: 'a[].c', rows: [{}, {}] }, { where: 'b' }]);

  });

});
