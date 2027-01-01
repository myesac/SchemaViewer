// ----------------------------------------------------------------------------------
//  Name:    schema-rename.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests what moves along when a schema in the registry gets another ID.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { DEFAULT_PLACES } from '../places';
import { loadCatalog, saveCatalog, type Catalog, type CatalogFile, type CatalogSchema } from '../registry';
import { planRename, renamed, saveRename } from '../schema-rename';
import { Workspace } from '../workspace';
import { fakeFolder } from './fake-folder';

// ── Fixtures ───────────────────────────────────────────────
const V = 'venue-definition-schemas', T = 'tam-schemas/change-candidates', N = 'tam-sheets/change-candidates';
const schema = (id: string) => ({ id, title: id, source_path: `${id}-schemas`, subscribers: [], versions: [] });

const disk = {
  'registry/catalog.json': JSON.stringify({ schemas: [schema('venue-definition'), schema('tam')] }),
  'registry/announced.json': JSON.stringify({ format: 'x', schemas: { 'tam': { date: '2027-01-01', versions: {} }, 'venue-definition': { versions: {} } } }),
  [`${V}/change-candidates/README.md`]: `See [tam](../../${T}/), [one](../../${T}/1.0.0/SCR-063-a.md#why) and [other](../../tam-schemas/1.0.0/RELEASE-NOTES.md).\r\n`,
  [`${T}/README.md`]: `[SCR-063](1.0.0/SCR-063-a.md) [all](../../${V}/change-candidates/README.md)\n`,
  [`${T}/1.0.0/SCR-063-a.md`]: '# SCR-063 — a\n\n[index](../README.md) [notes](../../1.0.0/RELEASE-NOTES.md)\n',
  [`${T}/1.0.0/schema/tam.schema.json`]: '{}',
  'tam-schemas/1.0.0/RELEASE-NOTES.md': '[SCR-063](../change-candidates/1.0.0/SCR-063-a.md)\n',
};

async function open(more: Record<string, string> = {}) {

  const f = fakeFolder({ ...disk, ...more }), ws = new Workspace(f.root, false), file = (await loadCatalog(ws))!;
  return { f, ws, file };

}

const edited = (c: Catalog, at: number, more: Partial<CatalogSchema>): Catalog => ({ ...c, schemas: c.schemas.map((s, i) => (i === at ? { ...s, ...more } : s)) });
const all = (f: ReturnType<typeof fakeFolder>): Record<string, string> => Object.fromEntries([...f.files.keys()].sort().map((p) => [p, f.text(p) ?? '']));
const saving = (ws: Workspace, file: CatalogFile, after: Catalog) => async () => void await saveCatalog(ws, file, after);

// ── Tests ──────────────────────────────────────────────────
describe('a schema with another ID or folder', () => {

  it('is told from schemas that were added, removed or edited', async () => {

    const { file: { catalog } } = await open(), [venue, tam] = catalog.schemas;
    expect(renamed(catalog, edited(catalog, 1, { id: 'tam-sheet' }))).toEqual([{ from: 'tam', to: 'tam-sheet' }]);
    expect(renamed(catalog, edited(catalog, 1, { source_path: 'tam-sheets' }))).toEqual([{ from: 'tam', to: 'tam' }]);
    expect(renamed(catalog, { schemas: [venue, { ...tam, title: 'New' }, { ...schema('other') }] })).toEqual([]);
    expect(renamed(catalog, { schemas: [venue, schema('other')] })).toEqual([]);

  });

  it('keeps its change requests where they are when only the ID changes', async () => {

    const { f, ws, file } = await open(), after = edited(file.catalog, 1, { id: 'tam-sheet' }), plan = await planRename(ws, file, DEFAULT_PLACES, after);
    expect([plan.moves, plan.changes.map((c) => c.path)]).toEqual([[], ['registry/announced.json']]);

    await saveRename(ws, plan, saving(ws, file, after));
    expect(Object.keys((JSON.parse(all(f)['registry/announced.json']) as { schemas: object }).schemas)).toEqual(['tam-sheet', 'venue-definition']);

  });

  it('takes its change requests and the links to them to another folder', async () => {

    const { f, ws, file } = await open(), after = edited(file.catalog, 1, { source_path: 'tam-sheets' }), plan = await planRename(ws, file, DEFAULT_PLACES, after);
    expect(plan.moves).toEqual([{ from: T, to: N, files: ['README.md', '1.0.0/SCR-063-a.md', '1.0.0/schema/tam.schema.json'] }]);

    const paths = await saveRename(ws, plan, saving(ws, file, after)), now = all(f);
    expect(Object.keys(now).filter((p) => p.startsWith(`${T}/`))).toEqual([]);
    expect(now[`${V}/change-candidates/README.md`]).toBe(`See [tam](../../${N}/), [one](../../${N}/1.0.0/SCR-063-a.md#why) and [other](../../tam-schemas/1.0.0/RELEASE-NOTES.md).\r\n`);
    expect(now[`${N}/README.md`]).toBe(disk[`${T}/README.md`]);
    expect(now[`${N}/1.0.0/SCR-063-a.md`]).toContain('[index](../README.md) [notes](../../../tam-schemas/1.0.0/RELEASE-NOTES.md)');
    expect(now['tam-schemas/1.0.0/RELEASE-NOTES.md']).toBe(`[SCR-063](../../${N}/1.0.0/SCR-063-a.md)\n`);
    expect(paths).toEqual(expect.arrayContaining([`${T}/README.md`, `${N}/README.md`, `${V}/change-candidates/README.md`]));

  });

  it('leaves everything as it was when the catalog cannot be saved', async () => {

    const { f, ws, file } = await open(), before = all(f), plan = await planRename(ws, file, DEFAULT_PLACES, edited(file.catalog, 1, { id: 'tam-sheet', source_path: 'tam-sheets' }));
    await expect(saveRename(ws, plan, async () => Promise.reject(new Error('locked')))).rejects.toThrow('locked');
    expect(all(f)).toEqual(before);

  });

  it('does not go into a folder that has change requests already', async () => {

    const { ws, file } = await open({ [`${N}/notes.txt`]: 'x' });
    await expect(planRename(ws, file, DEFAULT_PLACES, edited(file.catalog, 1, { source_path: 'tam-sheets' }))).rejects.toThrow('Choose another folder');

  });

});
