// ----------------------------------------------------------------------------------
//  Name:    airline-results.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests saying which airline a part of a file is about, and the results by airline.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { checkDataFiles } from '../check-files';
import { airlineFinder, airlinePlaces } from '../find-airlines';

// ── Fixtures ───────────────────────────────────────────────
const offer = { type: 'object', required: ['uid'], properties: { uid: { type: 'string' }, cost: { type: 'string' }, tags: { type: 'array' } } };
const as = (value: unknown) => ({ text: JSON.stringify(value), draft: '2020-12' as const });
const file = (path: string, value: unknown) => ({ path, text: typeof value === 'string' ? value : JSON.stringify(value) });
const good = { uid: 'a', cost: '1.00', tags: [] }, bad = { uid: 1, cost: 2, tags: [] };
const offers = { lastRun: 'x', venueOffers: { aal: [good, good], etd: [good, bad], 'etd_fff': [bad], 'ana-onboarding': [good, { cost: '1.00', tags: [] }] } };
const short = (r: Awaited<ReturnType<typeof checkDataFiles>>) => r.airlines.map((a) => [a.airline, a.total, a.invalid, a.errors]);

// ── Tests ──────────────────────────────────────────────────
describe('which airline a place is about', () => {

  it('takes the key it is under, without a suffix', () => {

    const of = airlineFinder(offers, 'offers.json');
    expect([of(['venueOffers', 'aal', '0']), of(['venueOffers', 'etd_fff', '0', 'cost']), of(['lastRun']), of([])]).toEqual(['AAL', 'ETD', '', '']);

  });

  it('takes an ICAO property, and the first one on the way down', () => {

    const of = airlineFinder({ list: [{ icao: 'AAL', partners: [{ icao: 'BAW' }] }, { icao: 'KLM', partners: [] }] }, 'x.json');
    expect([of(['list', '0', 'partners', '0', 'icao']), of(['list', '1'])]).toEqual(['AAL', 'KLM']);

  });

  it('takes the name of a file of one airline, and not any name with three letters', () => {

    const of = (path: string) => airlineFinder({ region: 'EU' }, path)(['region']);
    expect(['splitfiles/aal.json', 'x/ACA-Main.json', 'x/all-prospects.json', 'x/map.json', 'x/GM40-offers.json'].map(of)).toEqual(['AAL', 'ACA', '', '', '']);

  });

  it('knows every place with airlines', () => {

    expect(airlinePlaces({ a: { AAL: {}, ACA: {} }, b: [{ icao: 'KLM' }] })).toEqual([['a', 'AAL'], ['a', 'ACA'], ['b', '0']]);
    expect(airlinePlaces('x')).toEqual([]);

  });

});

describe('results by airline', () => {

  it('counts the entries and the errors of each, with most errors first', async () => {

    const r = await checkDataFiles({ files: [file('offers.json', offers)], schema: as(offer) });
    expect(short(r)).toEqual([['ETD', 3, 2, 4], ['ANA', 2, 1, 1], ['AAL', 2, 0, 0]]);
    expect(r.airlines[0]).toMatchObject({ files: ['offers.json'], causes: [{ where: 'uid', errors: 2 }, { where: 'cost', errors: 2 }] });
    expect(r.airlines.reduce((n, a) => n + a.errors, 0)).toBe(r.files[0].errors);

  });

  it('puts the files of one airline together, also those that cannot be read', async () => {

    const r = await checkDataFiles({ files: [file('splitfiles/AAL.json', bad), file('splitfiles/ACA.json', '{"uid": '), file('more/AAL.json', good), file('other.json', bad)], schema: as(offer) });
    expect(short(r)).toEqual([['', 1, 1, 2], ['AAL', 2, 1, 2], ['ACA', 1, 1, 1]]);
    expect(r.airlines[2].causes[0].message).toBe('Not valid JSON');

  });

  it('finds the airlines in a file that is checked as a whole', async () => {

    const whole = { type: 'object', required: ['owner'], properties: { lastRun: {}, venueOffers: { type: 'object', additionalProperties: { type: 'array', items: offer } } } };
    const r = await checkDataFiles({ files: [file('offers.json', offers)], schema: as(whole), listId: '' });
    expect(short(r)).toEqual([['ETD', 1, 1, 4], ['', 0, 0, 1], ['ANA', 1, 1, 1], ['AAL', 1, 0, 0]]);

  });

  it('says nothing when the files are about one airline, or none', async () => {

    expect((await checkDataFiles({ files: [file('AAL.json', bad), file('other.json', bad)], schema: as(offer) })).airlines).toEqual([]);
    // A schema for something else says nothing about the airlines in the file.
    expect((await checkDataFiles({ files: [file('offers.json', offers)], schema: as({ type: 'object', required: ['owner'] }), listId: '' })).airlines).toEqual([]);

  });

});
