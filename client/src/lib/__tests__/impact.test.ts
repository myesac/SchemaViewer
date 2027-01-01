// ----------------------------------------------------------------------------------
//  Name:    impact.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests the impact report: which definitions are found, what another version of the schema
//           does to them, and what the report says.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { parseCandidate } from '../candidates';
import { checkImpact, findDefinitions, leftOut, type VersionSchema } from '../impact';
import { effectOf, impactHtml, impactReport, requestsFor, type ImpactFor } from '../impact-report';
import { blocksOf } from '../plain-markdown';

// ── Fixtures ───────────────────────────────────────────────
const schema = (version: string, properties: object, required: string[]): VersionSchema => ({ version, draft: '2020-12', text: JSON.stringify({ type: 'object', properties: { airline_id: { type: 'string' }, definition_name: {}, portal_schema_version: {}, sections: { type: 'object' }, ...properties }, required, additionalProperties: false }) });
const v1 = schema('1.0.0', { old_name: {} }, ['airline_id']);
const v2 = schema('2.0.0', { old_name: {}, links: { type: 'array' } }, ['airline_id']);
const v3 = schema('3.0.0', { new_name: { type: 'string', maxLength: 3 } }, ['airline_id', 'new_name']);

const def = (airline: string, name: string, version: string, more = {}) => ({ airline_id: airline, definition_name: name, portal_schema_version: version, sections: {}, ...more });

const STORE = {
  ACA: { Definitions: { 'ACA-Main': def('ACA', 'ACA-Main', '2.0.0', { old_name: 'x', _assets: {} }) }, Releases: { 'ACA-Main_v1': def('ACA', 'ACA-Main', '2.0.0') } },
  FBU: { Definitions: { 'FBU-A': def('FBU', 'FBU-A', '1.0.0', { links: [] }), 'FBU-B': def('FBU', 'FBU-B', '3.0.0', { new_name: 'ok' }) } },
  ZZZ: { Definitions: { 'ZZZ-Main': def('ZZZ', 'ZZZ-Main', '2.0.0') } },
  lastRun: '2026-12-04',
};

const job = (files: Record<string, unknown>, skip = '') => ({ files: Object.entries(files).map(([path, v]) => ({ path, text: typeof v === 'string' ? v : JSON.stringify(v) })), target: v3, others: [v1, v2, v3], skip });
const rows = async (files: Record<string, unknown>, skip?: string) => (await checkImpact(job(files, skip))).checked.map((c) => [c.name, c.with, c.before, c.after, c.fresh, effectOf(c)]);

// ── Tests ──────────────────────────────────────────────────
describe('finding the definitions', () => {

  const shapes = [['airline_id', 'definition_name', 'portal_schema_version', 'sections', 'old_name']];
  const found = (v: unknown, file = 'a/store.json') => findDefinitions(v, file, shapes).map((d) => [d.name, d.airline, d.says, d.release]);

  it('works at any depth, for one file, a list and a map', () => {

    expect(found(STORE)).toEqual([['ACA-Main', 'ACA', '2.0.0', false], ['ACA-Main', 'ACA', '2.0.0', true], ['FBU-A', 'FBU', '1.0.0', false], ['FBU-B', 'FBU', '3.0.0', false], ['ZZZ-Main', 'ZZZ', '2.0.0', false]]);
    expect(found(def('ACA', '', 'x'), 'defs/ACA-Main.json')).toEqual([['ACA-Main', 'ACA', '', false]]);
    expect(found(def('ACA', '', '2.0.0'), 'Releases/ACA/ACA-Main_v2.json')).toEqual([['ACA-Main_v2', 'ACA', '2.0.0', true]]);
    expect(found([def('ACA', '', '2.0.0', { release_version: '4' }), def('', '', '')])).toEqual([['ACA', 'ACA', '2.0.0', true], ['item 2', '', '', false]]);

  });

  it('takes nothing that is something else', () => {

    expect([found({ AAL: { icao: 'AAL', risks: [] } }), found([1, null, 'x']), found({ airline_id: 'ACA', a: 1, b: 2, c: 3, d: 4 }), found('text')]).toEqual([[], [], [], []]);

  });

  it('can leave airlines out', () => {

    const out = leftOut(' zz*, VIA');
    expect(['ZZZ', 'ZZRW', 'VIA', 'VIAX', 'ACA', ''].map(out)).toEqual([true, true, true, false, false, false]);
    expect(leftOut('')('ACA')).toBe(false);

  });

});

describe('the impact of a version', () => {

  it('compares each definition with the version it names', async () => {

    expect(await rows({ 'store.json': STORE })).toEqual([
      ['ACA-Main', '2.0.0', 0, 2, 2, 'stops'],            // old_name is gone, new_name is missing; _assets does not count
      ['FBU-A', '1.0.0', 1, 2, 1, 'worse'],
      ['FBU-B', '', 0, 0, 0, 'already'],
      ['ZZZ-Main', '2.0.0', 0, 1, 1, 'stops'],
    ]);
    const r = await checkImpact(job({ 'store.json': STORE, 'broken.json': '{"a":', 'other.json': { a: 1 }, 'empty.json': '' }, 'ZZ*'));
    expect([r.releases, r.skipped, r.unread, r.causes.map((c) => [c.message, c.names])]).toEqual([1, 1, ['broken.json'], [['Missing required property "new_name"', ['ACA-Main', 'FBU-A']], ['Property "old_name" is not allowed here', ['ACA-Main']]]]);

  });

  it('uses the version before when a definition names none, or one that cannot be used', async () => {

    const list = [def('AAA', 'A', ''), def('BBB', 'B', '9.9.9', { new_name: 'long' }), def('CCC', 'C', '2.0.0', { new_name: 'ok' })];
    expect(await rows({ 'x.json': list })).toEqual([['A', '2.0.0', 0, 1, 1, 'stops'], ['B', '2.0.0', 1, 1, 1, 'worse'], ['C', '2.0.0', 1, 0, 0, 'starts']]);
    const broken = await checkImpact({ ...job({ 'x.json': list }), others: [v1, { ...v2, text: '{"type": 5}' }] });
    expect(broken.checked.map((c) => c.with)).toEqual(['1.0.0', '1.0.0', '1.0.0']);
    expect((await checkImpact({ ...job({ 'x.json': list }), others: [] })).checked.map(effectOf)).toEqual(['already', 'already', 'already']);
    await expect(checkImpact({ ...job({ 'x.json': list }), target: { ...v3, text: '{"type": 5}' } })).rejects.toThrow('The schema has an error');

  });

  it('keeps definitions with the same name in two files apart', async () => {

    const a = def('ACA', 'ACA-Main', '2.0.0', { new_name: 'a' }), r = await checkImpact(job({ 'a.json': a, 'b.json': def('ACA', 'ACA-Main', '2.0.0') }));
    expect(r.checked.map((c) => [c.file, c.before, c.after])).toEqual([['a.json', 1, 0], ['b.json', 0, 1]]);
    expect(r.causes).toMatchObject([{ names: ['ACA-Main'], errors: 1 }]);

  });

});

describe('the report', () => {

  const scr = (id: string, title: string, text: string) => parseCandidate(`# ${id} — ${title}\n\n${text}\n`, '3.0.0', `${id}-x.md`);
  const items = [scr('SCR-001', 'Names', '## What\n\n`old_name` becomes `new_name`.'), scr('SCR-002', 'Other', '## What\n\nIt.\n\n## More detail\n\nLike new_name, and `def_hero_carousel*`.')];
  const ids = (message: string, where: string) => requestsFor({ message, where }, items).map((c) => c.id);

  it('finds the requests that name what is wrong', () => {

    expect(ids('Missing required property "new_name"', 'new_name')).toEqual(['SCR-001']);
    expect(ids('Expected array, but got string', 'sections.def_hero_carousel_title.values[]')).toEqual(['SCR-002']);
    expect(ids('Missing required property "en-US"', 'sections.title')).toEqual([]);
    expect(ids('Property "new" is not allowed here', 'new')).toEqual([]);

  });

  it('has the numbers, the causes with links, and every definition', async () => {

    const impact = await checkImpact(job({ 'store.json': STORE }, 'ZZ*'));
    const about: ImpactFor = { impact, title: 'Venue', version: '3.0.0', draft: true, at: new Date(2027, 0, 1, 12).getTime(), print: 'ab12', data: 'Commair', skip: 'ZZ*', folder: 'cc/3.0.0', requests: 'cc', items };
    const text = impactReport(about), tables = blocksOf(text).flatMap((b) => (b.kind === 'table' ? [b.rows] : []));
    expect(text).toContain('# Venue 3.0.0 — impact on the definitions\n\nChecked 2027-01-01: 3 definitions of 2 airlines, from the folder “Commair”.');
    expect(text).toContain('3.0.0, which is a draft.');
    expect(text).toContain('1 published release is left out');
    expect(text).toContain('Also left out: ZZ* (1 definition).');
    expect(text).toContain('- **1 of 3 would stop being valid**: ACA-Main\n- **1 of 3 has errors already, and gets new ones**\n- 1 is on 3.0.0 already, 0 of them with errors');
    expect(text).toContain('| Missing required property `new_name` | `new_name` | ACA-Main, FBU-A | 2 | [SCR-001](SCR-001-x.md) |');
    expect(tables[1]).toEqual([
      ['Definition', 'Names version', 'Errors now', 'Errors with 3.0.0', 'New', 'Result'],
      ['ACA-Main', '2.0.0', '0', '2', '2', 'Stops being valid'], ['FBU-A', '1.0.0', '1', '2', '1', 'Gets new errors'], ['FBU-B', '3.0.0', '–', '0', '–', 'On it already, valid'],
    ]);

  });

  it('cannot be broken by what is in the data', async () => {

    const impact = await checkImpact(job({ 'x.json': def('ACA', 'A|<b>x</b>\n*y*', '2.0.0') }));
    const text = impactReport({ impact, title: 'V', version: '3.0.0', draft: false, at: 0, print: '', data: '<i>', skip: '', folder: 'cc/3.0.0', requests: 'cc', items: [] }), html = impactHtml('<x>', text);
    expect(blocksOf(text).flatMap((b) => (b.kind === 'table' ? b.rows.map((r) => r.length) : []))).toEqual([5, 5, 6, 6]);
    expect(html).toContain('<h1>V 3.0.0 — impact on the definitions</h1>');
    expect([/<b>|<i>|<x>/.test(html), html.includes('<h2>Each definition</h2>')]).toEqual([false, true]);

  });

});
