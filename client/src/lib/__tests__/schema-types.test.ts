// ----------------------------------------------------------------------------------
//  Name:    schema-types.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests the folders of each schema in the registry, and the first change request of one that
//           has none yet.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { idsIn, nextId, saveNew, targetsFor } from '../candidate-files';
import { newIndex, rowOf } from '../candidate-index';
import { readCandidates } from '../candidates';
import { DEFAULT_PLACES } from '../places';
import type { Catalog, CatalogSchema } from '../registry';
import { schemaTypes } from '../schema-types';
import { Workspace } from '../workspace';
import { fakeFolder } from './fake-folder';

// ── Helpers ────────────────────────────────────────────────
const schema = (id: string, more: Partial<CatalogSchema> = {}): CatalogSchema => ({ id, title: id.toUpperCase(), subscribers: [], versions: [], ...more });
const catalog = (...schemas: CatalogSchema[]): Catalog => ({ schemas });
const request = { question: false, title: 'A new sheet', folder: 'unassigned', who: 'Mark', on: '2027-01-02', breaking: 'Non-breaking', priority: 'Low', what: 'Add it', why: '', fallback: '', upgrade: '' };

// ── Tests ──────────────────────────────────────────────────
describe('the schemas as types', () => {

  it('finds the requests of each schema beside its versions, in the folder that the catalog names', () => {

    const all = schemaTypes(catalog(schema('tam-spreadsheet'), schema('venue-definition', { source_path: 'venue-definition-schemas' }), schema('other', { source_path: 'x/' })), DEFAULT_PLACES);
    expect(all.map((t) => [t.id, t.candidates, t.released, t.main])).toEqual([
      ['venue-definition', 'venue-definition-schemas/change-candidates', 'venue-definition-schemas', true],
      ['tam-spreadsheet', 'tam-spreadsheet-schemas/change-candidates', 'tam-spreadsheet-schemas', false],
      ['other', 'x/change-candidates', 'x', false],
    ]);

  });

  it('has the folders of the settings without a catalog', () => {

    expect(schemaTypes(undefined, DEFAULT_PLACES)).toEqual([{ id: '', title: 'Schema', candidates: 'venue-definition-schemas/change-candidates', released: 'venue-definition-schemas', main: true }]);

  });

});

describe('the first change request of another schema', () => {

  const main = '# All\n\n```markdown\n# SCR-nnn — <short title>\n\n- **Status:** Proposed\n\n## What\n\n<own template>\n\n## Costs\n\n<hours>\n```\n\nSCR-061 is on another branch.\n';
  const folder = () => fakeFolder({ 'cc/README.md': main, 'cc/3.0.0/SCR-002-b.md': '# SCR-002 — b\n' });

  it('gets the next number of all schemas, an index, and the template of the main index', async () => {

    const f = folder(), ws = new Workspace(f.root, false), id = nextId(await idsIn(ws, 'cc'), '');
    expect(id).toBe('SCR-062');

    const paths = await saveNew(ws, 'cc/tam', { ...request, id }, { folders: ['cc'], template: main, first: newIndex('TAM', '../README.md') });
    expect(paths).toEqual(['cc/tam/unassigned/SCR-062-a-new-sheet.md', 'cc/tam/README.md']);
    expect(await ws.read(paths[0])).toContain('## Costs');
    expect(rowOf(await ws.read(paths[1]), 'unassigned/SCR-062-a-new-sheet.md')).toMatchObject({ change: 'A new sheet', status: 'Proposed', approved: '' });

    // Each schema sees its own requests only.
    expect((await readCandidates(ws, 'cc'))!.flatMap((g) => g.items.map((c) => c.id))).toEqual(['SCR-002']);
    expect((await readCandidates(ws, 'cc/tam'))!.flatMap((g) => g.items.map((c) => c.id))).toEqual(['SCR-062']);
    expect(await ws.read('cc/README.md')).toBe(main);

  });

  it('can be for version 1.0.0, which is offered once', () => {

    expect(targetsFor({ folder: '', breaking: 'Non-breaking' }, [], []).map((t) => t.folder)).toEqual(['1.0.0', 'unassigned']);

  });

  it('refuses a number that another schema has', async () => {

    const ws = new Workspace(folder().root, false);
    await expect(saveNew(ws, 'cc/tam', { ...request, id: 'SCR-002' }, { folders: ['cc'] })).rejects.toThrow('SCR-002 is taken');
    expect(await ws.has('cc/tam/README.md')).toBe(false);

  });

});
