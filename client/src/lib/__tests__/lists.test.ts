// ----------------------------------------------------------------------------------
//  Name:    lists.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests checking every entry of a list against a schema, and what the session
//           keeps of large data files.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { findSampleLists, guessList, listEntries } from '../sample-lists';
import { isEmptySchema, loadSession, nothingOpen, rememberedList, rememberList, saveSession } from '../session';
import { validateAll } from '../validator';

// ── Fixtures ───────────────────────────────────────────────
const airline = (fleet?: unknown) => ({ prospect: true, risks: [{ id: 'R1' }, { note: 'x' }], ...(fleet === undefined ? {} : { fleet }) });
const data = { lastRun: 'x', airlines: { AAL: airline(1), 'A/C': airline(), BAW: airline('two') } };
const text = JSON.stringify(data, null, 2);
const schema = JSON.stringify({ type: 'object', properties: { fleet: { type: 'integer' } }, required: ['fleet'] });
const airlines = findSampleLists(data)[0].id;

// ── Tests ──────────────────────────────────────────────────
describe('listEntries', () => {

  it('names the entries by key, by a naming property or by position', () => {

    expect(listEntries(data, airlines).map((e) => e.name)).toEqual(['AAL', 'A/C', 'BAW']);
    const risks = findSampleLists(data).find((l) => l.label.endsWith('risks'))!;
    expect(listEntries(data, risks.id).slice(0, 2)).toMatchObject([{ name: 'AAL › R1', path: ['airlines', 'AAL', 'risks', '0'] }, { name: 'AAL › item 2' }]);

  });

  it('finds the same entries as findSampleLists', () => {

    for (const l of findSampleLists(data)) {

      expect(listEntries(data, l.id).map((e) => e.value)).toEqual(l.samples);

    }

  });

});

describe('guessList', () => {

  const guess = (...props: string[]) => guessList({ properties: Object.fromEntries(props.map((k) => [k, {}])) }, data, findSampleLists(data));

  it('picks the list whose entries have the properties of the schema', () => {

    expect(guess('prospect', 'risks', 'fleet')).toBe(airlines);
    expect(guess('lastRun', 'airlines')).toBe('');
    expect(guess('something', 'else')).toBe('');

  });

});

describe('checking every entry', () => {

  it('reports errors with the entry name and its place in the file', () => {

    const r = validateAll(schema, text, '2020-12', undefined, undefined, airlines);
    expect(r.entries).toEqual({ total: 3, invalid: 2, wrong: ['A/C', 'BAW'] });
    expect(r.dataValid).toBe(false);
    expect(r.dataProblems.map((p) => [p.entry, p.path, p.message])).toEqual([
      ['A/C', '/airlines/A~1C', 'Missing required property "fleet"'],
      ['BAW', '/airlines/BAW/fleet', 'Expected integer, but got string'],
    ]);
    expect(text.slice(r.dataProblems[1].offset, r.dataProblems[1].offset + 5)).toBe('"two"');

  });

  it('checks the whole document without a list, or when the list is not there', () => {

    expect(validateAll(schema, text, '2020-12').entries).toBeNull();
    expect(validateAll(schema, '{"fleet":1}', '2020-12', undefined, undefined, airlines)).toMatchObject({ entries: null, dataValid: true });

  });

  it('counts every error but lists only the first 1000', () => {

    const many = JSON.stringify(Array.from({ length: 1500 }, () => ({ a: 1 })));
    const r = validateAll(schema, many, '2020-12', undefined, undefined, '[0]');
    expect([r.dataErrors, r.dataProblems.length]).toEqual([1500, 1000]);

  });

});

describe('session', () => {

  beforeEach(() => {

    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) });

  });

  it('leaves a large unchanged data file on disk, but keeps unsaved changes', () => {

    const big = 'x'.repeat(600_000);
    const first = loadSession();
    expect([first.savedText, first.dataSaved]).toEqual([first.schemaText, first.dataText]);
    saveSession({ ...loadSession(), dataText: big, dataSaved: big, dataPath: 'big.json' });
    expect(loadSession()).toMatchObject({ dataText: '', dataPath: 'big.json', dataReload: true });
    saveSession({ ...loadSession(), dataText: `${big}!`, dataSaved: big, dataPath: 'big.json', dataReload: false });
    expect(loadSession().dataText).toHaveLength(600_001);

  });

  it('starts empty, and knows when there is nothing to go back to', () => {

    const s = loadSession();
    expect([isEmptySchema(JSON.parse(s.schemaText)), s.dataText, nothingOpen(s)]).toEqual([true, '', true]);
    expect(nothingOpen({ ...s, dataText: '[1]' })).toBe(false);
    expect(nothingOpen({ ...s, schemaText: '{"type":"object"}' })).toBe(false);
    expect(nothingOpen({ ...s, doc: { name: 'a', path: 'a.json' } })).toBe(false);

  });

  it('remembers which list a schema describes', () => {

    rememberList('a.schema.json', airlines);
    expect([rememberedList('a.schema.json'), rememberedList('b.schema.json')]).toEqual([airlines, undefined]);

  });

});
