// ----------------------------------------------------------------------------------
//  Name:    results-csv.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests the errors as a CSV file.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { csvName, resultsCsv } from '../results-csv';
import { findSampleLists } from '../sample-lists';
import { validateAll } from '../validator';

const rowsOf = (csv: string) => csv.replace('\uFEFF', '').trimEnd().split('\r\n');

describe('resultsCsv', () => {

  const schema = JSON.stringify({ type: 'object', properties: { fleet: { type: 'integer' }, tags: { items: { maxLength: 3 } } }, required: ['fleet'] });

  it('has a row for each error, with its entry, place, value and line', () => {

    const data = { airlines: { AAL: { tags: ['ok', 'long, "one"'] }, 'A/C': { fleet: -5.5 }, BAW: { fleet: { n: 1 } } } };
    const text = JSON.stringify(data, null, 2);
    const list = findSampleLists(data)[0].id;
    const { dataProblems } = validateAll(schema, text, '2020-12', undefined, undefined, list);
    expect(rowsOf(resultsCsv(dataProblems, text)).sort()).toEqual([
      'A/C,fleet,"Expected integer, but got number",-5.5,10',
      'AAL,fleet,"Missing required property ""fleet""",,3',
      'AAL,tags[1],Too long: at most 3 characters allowed,"long, ""one""",6',
      'BAW,fleet,"Expected integer, but got object",,13',
      'Entry,Place,Problem,Value found,Line',
    ]);

  });

  it('leaves out the entry for a whole file, and does not let data run as a formula', () => {

    const text = '{"fleet": "=1+1"}';
    const csv = resultsCsv(validateAll(schema, text, '2020-12').dataProblems, text);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(rowsOf(csv)).toEqual(['Place,Problem,Value found,Line', 'fleet,"Expected integer, but got string",\'=1+1,1']);

  });

});

describe('csvName', () => {

  it('names the data and the schema', () => {

    expect(csvName('ACA.json', 'venue-definition 2.1.0')).toBe('ACA errors (venue-definition 2.1.0).csv');
    expect(csvName('', 'a/b.schema.json')).toBe('data errors (a-b).csv');

  });

});
