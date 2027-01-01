// ----------------------------------------------------------------------------------
//  Name:    check-files.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests checking several data files with one schema.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { checkDataFiles } from '../check-files';
import { applyFixes } from '../fix-all';
import { writeTexts } from '../write-texts';
import { fakeFolder } from './fake-folder';
import { baseUriFor, loadExternals } from '../refs';
import { Workspace } from '../workspace';

// ── Fixtures ───────────────────────────────────────────────
const text = JSON.stringify({ type: 'object', required: ['region'], properties: { region: { type: 'string' }, seats: { type: 'integer' } } });
const schema = { text, draft: '2020-12' as const };
const file = (path: string, value: unknown) => ({ path, text: typeof value === 'string' ? value : JSON.stringify(value) });

const files = [
  file('a/good.json', { region: 'EU' }),
  file('a/bad.json', { seats: 'x' }),
  file('b/list.json', { lastRun: 'x', airlines: { AAL: { region: 'US', seats: 1 }, BAW: { seats: 2 }, KLM: { seats: 3 } } }),
  file('b/broken.json', '{"region": '),
  file('b/empty.json', ''),
];

// ── Tests ──────────────────────────────────────────────────
describe('checkDataFiles', () => {

  it('checks each file as when it is opened, and puts the causes together', async () => {

    const steps: number[] = [];
    const r = await checkDataFiles({ files, schema }, (n) => steps.push(n));
    expect(r.files).toMatchObject([
      { path: 'a/good.json', ok: true, errors: 0, entries: null },
      { path: 'a/bad.json', ok: false, errors: 2, entries: null },
      { path: 'b/list.json', ok: false, errors: 2, entries: { total: 3, invalid: 2 } },
      { path: 'b/broken.json', ok: false, note: 'Not valid JSON' },
      { path: 'b/empty.json', ok: false, note: 'The file is empty' },
    ]);
    expect(r.causes[0]).toMatchObject({ message: 'Missing required property "region"', names: ['a/bad.json', 'b/list.json'] });
    expect(r.causes).toHaveLength(4);
    expect(steps).toEqual([0, 1, 2, 3, 4]);

  });

  it('exports every error with its file', async () => {

    const { exported } = await checkDataFiles({ files, schema });
    const problem = 'Missing required property "region"';
    expect(exported.map((f) => [f.file, f.errors.length])).toEqual([['a/good.json', 0], ['a/bad.json', 2], ['b/list.json', 2], ['b/broken.json', exported[3].errors.length], ['b/empty.json', 1]]);
    expect(exported[2].errors).toEqual([{ entry: 'BAW', place: 'region', problem, line: 1 }, { entry: 'KLM', place: 'region', problem, line: 1 }]);
    expect(exported[3].errors.length).toBeGreaterThan(0);
    expect(exported[4].errors).toEqual([{ place: '', problem: 'The file is empty', line: 1 }]);

  });

  it('does not count "_assets", unless the schema has it', async () => {

    const strict = { type: 'object', additionalProperties: false, properties: { region: { type: 'string' }, seats: { type: 'integer' }, name: { type: 'string' } } };
    const data = [file('list.json', { lastRun: 'x', airlines: { AAL: { region: 'US', seats: 1, name: 'x', _assets: { logo: 1 } }, BAW: { region: 2, seats: 1, name: 'x', _assets: {} }, KLM: { region: 'EU', seats: 1, name: 'x', _other: 1, _assets: {} } } })];
    const r = await checkDataFiles({ files: data, schema: { ...schema, text: JSON.stringify(strict) } });
    expect(r.files[0]).toMatchObject({ errors: 2, entries: { total: 3, invalid: 2 } });
    expect(r.exported[0].errors.map((e) => [e.entry, e.place])).toEqual([['BAW', 'region'], ['KLM', '_other']]);

    const known = { ...strict, properties: { ...strict.properties, _assets: { type: 'string' } } };
    expect((await checkDataFiles({ files: data, schema: { ...schema, text: JSON.stringify(known) } })).files[0].entries?.invalid).toBe(3);

  });

  it('uses the list that was chosen for the schema', async () => {

    const r = await checkDataFiles({ files: [files[2]], schema, listId: '' });
    expect(r.files[0].entries).toBeNull();

  });

  it('says what is wrong with the schema', async () => {

    await expect(checkDataFiles({ files, schema: { ...schema, text: '{"type":"nope"}' } })).rejects.toThrow('The schema has an error');

  });

});

describe('correcting several files', () => {

  it('has a row for each place in each file, and the changes make the files match', async () => {

    const { causes } = await checkDataFiles({ files, schema });
    const region = causes.find((c) => c.message.includes('region'))!;
    expect(region).toMatchObject({ fix: { what: 'region', input: { kind: 'text' }, rows: [
      { file: 'a/bad.json', place: '/region' }, { file: 'b/list.json', place: '/airlines/BAW/region', name: 'BAW' }, { file: 'b/list.json', name: 'KLM' }] } });
    expect(causes.find((c) => c.message === 'Not valid JSON')!.fix).toBeNull();
    const text = applyFixes(files[2].text, region.fix!.rows.filter((r) => r.file === 'b/list.json').map((r) => ({ place: r.place, value: 'EU' })));
    expect((await checkDataFiles({ files: [{ path: 'x', text }], schema })).files[0].ok).toBe(true);

  });

  const folder = () => {

    const f = fakeFolder({ 'a.json': '{\r\n}', 'b.json': '{}' });
    return { f, ws: new Workspace(f.root as never) };

  };

  it('saves all files, and keeps their line endings', async () => {

    const { f, ws } = folder();
    await writeTexts(ws, [{ path: 'a.json', before: '{\n}', after: '[\n]' }, { path: 'b.json', before: '{}', after: '[]' }]);
    expect([f.text('a.json'), f.text('b.json')]).toEqual(['[\r\n]', '[]']);

  });

  it('changes nothing when a file is different by now, or cannot be written', async () => {

    const { f, ws } = folder();
    await expect(writeTexts(ws, [{ path: 'a.json', before: '{\n}', after: 'x' }, { path: 'b.json', before: 'old', after: 'x' }])).rejects.toThrow('b.json was changed');
    const write = ws.write.bind(ws);
    ws.write = async (p, t) => (p === 'b.json' ? Promise.reject(new Error('locked')) : write(p, t));
    await expect(writeTexts(ws, [{ path: 'a.json', before: '{\n}', after: '[\n]' }, { path: 'b.json', before: '{}', after: 'x' }])).rejects.toThrow('locked. All files are as they were');
    expect([f.text('a.json'), f.text('b.json')]).toEqual(['{\r\n}', '{}']);

  });

});

describe('loadExternals', () => {

  it('follows references through other schemas, also in a circle', async () => {

    const disk: Record<string, unknown> = { 's/b.json': { $ref: 'c.json' }, 's/c.json': { $ref: 'b.json' } };
    const ws = { files: Object.keys(disk).map((path) => ({ path })), findById: () => undefined, read: async (p: string) => JSON.stringify(disk[p]) } as unknown as Workspace;
    const main = { properties: { x: { $ref: 'b.json' }, y: { $ref: 'gone.json' } } };
    const r = await loadExternals(main, baseUriFor(main, 's/a.json'), ws);
    expect(Object.entries(r).map(([u, e]) => [u.split('/').pop(), e.status])).toEqual([['b.json', 'ok'], ['gone.json', 'error'], ['c.json', 'ok']]);

  });

});
