// ----------------------------------------------------------------------------------
//  Name:    results-csv.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests the errors as a CSV file.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { resultsCsv } from '../results-csv';

const rowsOf = (csv: string) => csv.replace('\uFEFF', '').trimEnd().split('\r\n');

describe('resultsCsv', () => {

  it('has a row for each error, with the entry when a list was checked', () => {

    const csv = resultsCsv([{ file: 'a.json', errors: [
      { entry: 'AAL', place: 'tags[1]', problem: 'Too long', value: 'long, "one"', line: 6 },
      { entry: 'BAW', place: 'fleet', problem: 'Missing required property "fleet"', line: 3 },
      { entry: 'KLM', place: 'fleet', problem: 'Expected integer', value: null, line: 9 },
    ] }]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(rowsOf(csv)).toEqual(['Entry,Place,Problem,Value found,Line', 'AAL,tags[1],Too long,"long, ""one""",6', 'BAW,fleet,"Missing required property ""fleet""",,3', 'KLM,fleet,Expected integer,null,9']);

  });

  it('has the file when there are several, and no row for one without errors', () => {

    const csv = resultsCsv([{ file: 'a.json', errors: [] }, { file: 'b/c.json', errors: [{ place: '', problem: 'The file is empty', line: 1 }] }]);
    expect(rowsOf(csv)).toEqual(['File,Place,Problem,Value found,Line', 'b/c.json,,The file is empty,,1']);

  });

  it('does not let data run as a formula, and leaves numbers alone', () => {

    const error = (value: string | number) => ({ place: 'fleet', problem: 'x', value, line: 1 });
    expect(rowsOf(resultsCsv([{ file: 'a.json', errors: [error('=1+1'), error('@x'), error(-5.5)] }])).slice(1)).toEqual(["fleet,x,'=1+1,1", "fleet,x,'@x,1", 'fleet,x,-5.5,1']);

  });

});
