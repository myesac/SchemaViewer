// ----------------------------------------------------------------------------------
//  Name:    lists.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests checking every entry of a list against a schema, and what the session
//           keeps of large data files.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { findSampleLists, guessList, listEntries, listFor, withAlike } from '../sample-lists';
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

describe('entries at any depth', () => {

  const names = { properties: { airline_id: {}, definition_name: {}, sections: {} } };
  const def = (airline_id: string, more = {}) => ({ airline_id, definition_name: 'x', sections: {}, ...more });
  const store = {
    ACA: { Definitions: { 'ACA-Main': def('ACA') }, Releases: { 'ACA-Main_v1': def('ACA') } },
    FBU: { Definitions: { Main: def('FBU'), Other: def('FBU') }, notes: [def('FBU', { id: 'N1' }), def('FBU')] },
    FWI: { Definitions: { Main: def('FWI') } },
    lastRun: 'x',
  };
  const listsOf = (v: unknown, s: unknown = names) => withAlike(s, v, findSampleLists(v));
  const pick = (v: unknown, chosen?: string, s: unknown = names) => listsOf(v, s).find((l) => l.id === listFor(chosen, s, v, listsOf(v, s)));

  it('finds them all, without the published releases, and gives each its own name', () => {

    const list = pick(store)!;
    expect(list).toMatchObject({ label: 'Each entry like the schema, without 1 published release', spread: { releases: 1 } });
    expect(listEntries(store, list.id).map((e) => e.name)).toEqual(['ACA › Definitions › ACA-Main', 'FBU › Definitions › Main', 'FBU › Definitions › Other', 'FBU › notes › N1', 'FBU › notes › item 2', 'FWI › Definitions › Main']);
    expect(listEntries(store, list.id).map((e) => e.value)).toEqual(list.samples);
    expect(listEntries(store, list.id)[3].path).toEqual(['FBU', 'notes', '0']);

  });

  it('gives names that are as short as they can be', () => {

    const named = (v: unknown) => listEntries(v, pick(v)!.id).map((e) => e.name);
    expect(named({ ACA: { Definitions: { 'ACA-Main': def('ACA') } }, FBU: { Definitions: { 'FBU-Main': def('FBU') } } })).toEqual(['ACA-Main', 'FBU-Main']);
    expect(named({ ACA: { Definitions: { Main: def('ACA') } }, FBU: { Definitions: { Main: def('FBU') } } })).toEqual(['ACA › Main', 'FBU › Main']);
    expect(named({ offers: { aal: [def('', { id: 1 }), def('', { id: 2 })], baw: [def('', { id: 1 })] } })).toEqual(['aal › 1', 'aal › 2', 'baw › 1']);
    expect(named({ offers: { aal: [def('', { id: 1 }), def('', { id: 1 })], baw: [def('')] } })).toEqual(['offers › aal › item 1', 'offers › aal › item 2', 'offers › baw › item 1']);

  });

  it('finds a single one, and releases when there is nothing else', () => {

    expect(pick({ ACA: { Definitions: { Main: def('ACA') } } })?.samples).toHaveLength(1);
    expect(pick({ ACA: { Releases: { v1: def('ACA') } }, FBU: { Releases: { v1: def('FBU'), v2: def('FBU') } } })).toMatchObject({ label: 'Each entry like the schema', samples: { length: 3 } });

  });

  it('is not used when the whole document or one list is enough', () => {

    expect(listsOf(def('ACA')).some((l) => l.spread)).toBe(false);
    expect(pick({ ACA: def('ACA'), FBU: def('FBU') })?.id).toBe('[1]');
    expect(pick([def('ACA'), def('FBU')])?.id).toBe('[0]');
    expect(pick({ a: 1 })).toBeUndefined();
    expect(pick(store, undefined, {})).toBeUndefined();

  });

  it('never leaves out entries that a list has', () => {

    // The third one is hardly like the schema, but it stands beside two that are.
    const v = { airlines: { ACA: def('ACA'), FBU: def('FBU'), FWI: { a: 1 } }, template: { empty: def('') } };
    expect(listEntries(v, pick(v)!.id).map((e) => e.name)).toEqual(['ACA', 'FBU', 'FWI', 'empty']);
    // Only together do these have the properties of the schema.
    const sparse = { airlines: { ACA: { airline_id: 1 }, FBU: { sections: 1 }, FWI: def('FWI') }, template: { empty: def('') } };
    expect(listsOf(sparse).some((l) => l.spread)).toBe(true);
    expect(pick(sparse)?.id).toBe('["airlines",1]');

  });

  it('uses the chosen list only when the data has it', () => {

    expect(listFor('', names, store, listsOf(store))).toBe('');
    expect(pick(store, '["airlines",1]')?.spread).toBeTruthy();
    expect(pick(store, '["FBU","Definitions",1]')?.samples).toHaveLength(2);
    expect(pick(store, JSON.stringify({ like: ['older', 'names'] }))?.spread).toBeTruthy();
    expect(pick([def('ACA'), def('FBU')], JSON.stringify({ like: ['older'] }))?.id).toBe('[0]');

  });

  it('reports errors by these names', () => {

    const r = validateAll(JSON.stringify({ properties: { ...names.properties, definition_name: { const: 'x' }, airline_id: { enum: ['ACA', 'FBU'] } } }), JSON.stringify(store), '2020-12', undefined, undefined, pick(store)!.id);
    expect(r.entries).toEqual({ total: 6, invalid: 1, wrong: ['FWI › Definitions › Main'] });
    expect(r.dataProblems[0].path).toBe('/FWI/Definitions/Main/airline_id');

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
