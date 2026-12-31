// ----------------------------------------------------------------------------------
//  Name:    results-json.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests the errors as a JSON file.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { exportedErrors, exportName, resultsJson } from '../results-json';
import { findSampleLists } from '../sample-lists';
import { validateAll } from '../validator';

describe('exportedErrors', () => {

  const schema = JSON.stringify({ type: 'object', properties: { fleet: { type: 'integer' }, tags: { items: { maxLength: 3 } } }, required: ['fleet'] });

  it('has each error with its entry, place, value and line', () => {

    const data = { airlines: { AAL: { tags: ['ok', 'long, "one"'] }, 'A/C': { fleet: -5.5 }, BAW: { fleet: { n: 1 } }, KLM: { fleet: null } } };
    const text = JSON.stringify(data, null, 2);
    const { dataProblems } = validateAll(schema, text, '2020-12', undefined, undefined, findSampleLists(data)[0].id);
    const found = exportedErrors(dataProblems, text);
    expect(found).toHaveLength(5);
    expect(found).toEqual(expect.arrayContaining([
      { entry: 'A/C', place: 'fleet', problem: 'Expected integer, but got number', value: -5.5, line: 10 },
      { entry: 'AAL', place: 'fleet', problem: 'Missing required property "fleet"', line: 3 },
      { entry: 'AAL', place: 'tags[1]', problem: 'Too long: at most 3 characters allowed', value: 'long, "one"', line: 6 },
      { entry: 'BAW', place: 'fleet', problem: 'Expected integer, but got object', line: 13 },
      { entry: 'KLM', place: 'fleet', problem: 'Expected integer, but got null', value: null, line: 18 },
    ]));

  });

  it('leaves out the entry for a whole file', () => {

    const text = '{"fleet": "=1+1"}';
    expect(exportedErrors(validateAll(schema, text, '2020-12').dataProblems, text)).toEqual([{ place: 'fleet', problem: 'Expected integer, but got string', value: '=1+1', line: 1 }]);

  });

});

describe('resultsJson', () => {

  it('says what it is, when it was made and with which schema', () => {

    const text = resultsJson([{ file: 'a.json', errors: [] }], 'venue-definition 2.1.0', new Date(0));
    expect(JSON.parse(text)).toEqual({ format: 'viasat-schema-hub/errors', version: 1, created: '1970-01-01T00:00:00.000Z', schema: 'venue-definition 2.1.0', files: [{ file: 'a.json', errors: [] }] });

  });

});

describe('exportName', () => {

  it('names the data and the schema', () => {

    expect(exportName('ACA.json', 'venue-definition 2.1.0', 'json')).toBe('ACA errors (venue-definition 2.1.0).json');
    expect(exportName('', 'a/b.schema.json', 'csv')).toBe('data errors (a-b).csv');

  });

});
