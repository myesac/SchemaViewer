// ----------------------------------------------------------------------------------
//  Name:    check-files.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests checking several data files with one schema.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { checkDataFiles } from '../check-files';
import { readExport } from '../compare-results';
import { baseUriFor, loadExternals } from '../refs';
import type { Workspace } from '../workspace';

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

  it('exports every error with its file, which cannot be compared with one file', async () => {

    const { csv } = await checkDataFiles({ files, schema });
    const rows = csv.trim().split('\r\n');
    expect(rows[0]).toContain('File,Entry,Place,Problem,Value found,Line');
    expect(rows.filter((x) => x.startsWith('b/list.json'))).toEqual(['b/list.json,BAW,region,"Missing required property ""region""",,1', 'b/list.json,KLM,region,"Missing required property ""region""",,1']);
    expect(rows.at(-1)).toBe('b/empty.json,,,The file is empty,,1');
    expect(() => readExport(csv)).toThrow('several files');

  });

  it('uses the list that was chosen for the schema', async () => {

    const r = await checkDataFiles({ files: [files[2]], schema, listId: '' });
    expect(r.files[0].entries).toBeNull();

  });

  it('says what is wrong with the schema', async () => {

    await expect(checkDataFiles({ files, schema: { ...schema, text: '{"type":"nope"}' } })).rejects.toThrow('The schema has an error');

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
