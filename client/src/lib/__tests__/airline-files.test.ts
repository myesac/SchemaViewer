// ----------------------------------------------------------------------------------
//  Name:    airline-files.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests splitting a file by ICAO, and keeping the files, the main file and the
//           schema in step.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { checkFiles, loadSource, planSplit, verifyAligned, writeSplit } from '../airline-files';
import { findAirlineLists } from '../find-airlines';
import { inferSchema } from '../infer';
import { Workspace } from '../workspace';
import { fakeFolder } from './fake-folder';

// ── Fixtures ───────────────────────────────────────────────
const main = { lastRun: '2026-12-10', airlines: { AAL: { fleet: 3 }, ACA: { fleet: 5, note: 'x' } } };
const names = (v: unknown) => findAirlineLists(v).map((l) => `${l.label}: ${l.entries.map((e) => e.name).join(' ')}`);

function open(files: Record<string, unknown>) {

  const f = fakeFolder(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)])));
  return { ws: new Workspace(f.root), text: f.text };

}

async function split(ws: Workspace, remove: string[] = []) {

  const source = await loadSource(ws, 'data/all.json');
  await writeSplit(ws, source, planSplit(source)!, remove);

}

const states = async (ws: Workspace) => {

  const p = planSplit(await loadSource(ws, 'data/all.json'))!;
  return { items: p.items.map((x) => `${x.name} ${x.state}`), gone: p.gone, ready: p.ready };

};

// ── Tests ──────────────────────────────────────────────────
describe('finding the airlines', () => {

  it('finds them at the top level, beside other values', () => {

    expect(names({ lastRun: 'x', ACA: {}, ETD_FFF: {}, ZZRW: {} })).toEqual(['the top level: ACA ETD_FFF ZZRW']);

  });

  it('finds them below, in lower case, and prefers a place named after airlines', () => {

    expect(names({ tags: ['a'], venueOffers: { aal: [1], 'ana-domestic': [2] } })).toEqual(['venueOffers: aal ana-domestic']);
    expect(names({ airports: { LHR: {}, JFK: {} }, airlines: { ACA: {}, AAL: {} } })).toEqual(['airlines: ACA AAL', 'airports: LHR JFK']);

  });

  it('finds a list with an ICAO property, and groups several items of one airline', () => {

    expect(names({ airlines: [{ icao: 'AAL' }, { icao: 'ACA' }] })).toEqual(['airlines: AAL ACA']);
    expect(findAirlineLists([{ icao: 'AAL', n: 1 }, { icao: 'ACA', n: 2 }, { icao: 'AAL', n: 3 }])[0].entries[0]).toEqual({ name: 'AAL', value: [{ icao: 'AAL', n: 1 }, { icao: 'AAL', n: 3 }] });

  });

  it('finds nothing in other data, and mentions airlines without data', () => {

    expect(names({ name: 'x', address: { city: {}, street: {} }, items: [{ id: 'AAL' }] })).toEqual([]);
    expect(findAirlineLists({ AAL: {}, ACA: null })[0].ignored).toEqual(['ACA']);

  });

});

describe('splitting', () => {

  it('writes the entries unchanged to a folder named after the file', async () => {

    const { ws, text } = open({ 'data/all.json': main });
    await split(ws);
    expect(JSON.parse(text('data/all/ACA.json')!)).toEqual(main.airlines.ACA);
    expect(await states(ws)).toEqual({ items: ['AAL same', 'ACA same'], gone: [], ready: true });

  });

  it('sees what is new, changed and gone, and deletes only what was agreed', async () => {

    const { ws } = open({ 'data/all.json': main, 'data/all/AAL.json': '{ "fleet": 3 }', 'data/all/ACA.json': { fleet: 1 }, 'data/all/BAW.json': {}, 'data/all/DLH.json': {}, 'data/all/x.schema.json': {} });
    expect(await states(ws)).toEqual({ items: ['AAL same', 'ACA changed'], gone: ['BAW.json', 'DLH.json'], ready: false });
    await split(ws, ['BAW.json']);
    expect(await states(ws)).toEqual({ items: ['AAL same', 'ACA same'], gone: ['DLH.json'], ready: true });

  });

  it('leaves out airlines that were unticked', async () => {

    const { ws } = open({ 'data/all.json': main });
    expect(planSplit(await loadSource(ws, 'data/all.json'), { skip: ['AAL'] })!.items.map((x) => x.name)).toEqual(['ACA']);

  });

  it('makes file names that Windows accepts and that do not clash', async () => {

    const { ws } = open({ 'data/all.json': { AUX: {}, 'ETD_F/1': {}, AAL: {}, aal: {} } });
    expect(planSplit(await loadSource(ws, 'data/all.json'))!.items.map((x) => x.file)).toEqual(['AUX_.json', 'ETD_F_1.json', 'AAL.json', 'aal_.json']);

  });

  it('says where a syntax error is, and warns about very large numbers', async () => {

    await expect(loadSource(open({ 'data/all.json': '{\n"AAL": \n}' }).ws, 'data/all.json')).rejects.toThrow(/line \d/);
    expect((await loadSource(open({ 'data/all.json': '{"AAL":{"n":12345678901234567890}}' }).ws, 'data/all.json')).bigNumbers).toBe(true);

  });

});

describe('keeping files and schema in step', () => {

  const text = JSON.stringify(inferSchema(Object.values(main.airlines), '2020-12', { required: 'present', formats: true, closed: false, enums: false }));
  const schema = { text, draft: '2020-12' as const, path: 'all.schema.json' };

  async function ready() {

    const o = open({ 'data/all.json': main, 'all.schema.json': `${text}\n` });
    await split(o.ws);
    return o;

  }

  const verify = (ws: Workspace, s = schema) => verifyAligned(ws, 'data/all.json', {}, s);

  it('passes when everything agrees', async () => {

    expect((await verify((await ready()).ws)).map((x) => x.name)).toEqual(['AAL', 'ACA']);

  });

  it('stops when a file or the main file was changed', async () => {

    const { ws } = await ready();
    await ws.write('data/all/AAL.json', '{"fleet":4}');
    await expect(verify(ws)).rejects.toThrow('AAL.json');
    await split(ws);
    await ws.write('data/all.json', JSON.stringify({ airlines: { ...main.airlines, BAW: { fleet: 1 } } }));
    await expect(verify(ws)).rejects.toThrow('BAW.json');

  });

  it('stops when a file does not match the schema, or the schema is not saved', async () => {

    const { ws } = await ready();
    await ws.write('data/all.json', JSON.stringify({ airlines: { AAL: { fleet: 3 }, ACA: {} } }));
    await split(ws);
    await expect(verify(ws)).rejects.toThrow('ACA');
    await expect(verify(ws, { ...schema, text: '{}' })).rejects.toThrow('Save it first');

  });

  it('groups what is wrong by cause', async () => {

    const { ws } = open({ 'data/all.json': { AAL: {}, ACA: {}, BAW: { fleet: 1 } } });
    const plan = planSplit(await loadSource(ws, 'data/all.json'))!;
    const r = await checkFiles(plan.items, schema);
    expect(r).toMatchObject({ total: 3, failed: ['AAL', 'ACA'], causes: [{ names: ['AAL', 'ACA'] }] });
    await expect(checkFiles(plan.items, { ...schema, text: '{"type":"nothing"}' })).rejects.toThrow('schema has an error');

  });

});
