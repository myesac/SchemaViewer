// ----------------------------------------------------------------------------------
//  Name:    schema-rename.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests what moves along when a schema in the registry gets another ID.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { DEFAULT_PLACES } from '../places';
import { loadCatalog, saveCatalog, type Catalog, type CatalogFile } from '../registry';
import { planRename, renamed, saveRename } from '../schema-rename';
import { Workspace } from '../workspace';
import { fakeFolder } from './fake-folder';

// ── Fixtures ───────────────────────────────────────────────
const C = 'change-candidates';
const schema = (id: string) => ({ id, title: id, source_path: `${id}-schemas`, subscribers: [], versions: [] });

const disk = {
  'registry/catalog.json': JSON.stringify({ schemas: [schema('venue-definition'), schema('tam')] }),
  'registry/announced.json': JSON.stringify({ format: 'x', schemas: { 'tam': { date: '2027-01-01', versions: {} }, 'venue-definition': { versions: {} } } }),
  [`${C}/README.md`]: 'See [tam](tam/), [one](tam/1.0.0/SCR-063-a.md#why) and [other](tamper/x.md).\r\n',
  [`${C}/tam/README.md`]: '[SCR-063](1.0.0/SCR-063-a.md) [all](../README.md)\n',
  [`${C}/tam/1.0.0/SCR-063-a.md`]: '# SCR-063 — a\n\n[index](../README.md) [long way](../../tam/README.md)\n',
  [`${C}/tam/1.0.0/schema/tam.schema.json`]: '{}',
  'tam-schemas/1.0.0/RELEASE-NOTES.md': `[SCR-063](../../${C}/tam/1.0.0/SCR-063-a.md)\n`,
};

async function open(more: Record<string, string> = {}) {

  const f = fakeFolder({ ...disk, ...more }), ws = new Workspace(f.root, false), file = (await loadCatalog(ws))!;
  return { f, ws, file };

}

const withId = (c: Catalog, at: number, id: string): Catalog => ({ ...c, schemas: c.schemas.map((s, i) => (i === at ? { ...s, id } : s)) });
const all = (f: ReturnType<typeof fakeFolder>): Record<string, string> => Object.fromEntries([...f.files.keys()].sort().map((p) => [p, f.text(p) ?? '']));
const saving = (ws: Workspace, file: CatalogFile, after: Catalog) => async () => void await saveCatalog(ws, file, after);

// ── Tests ──────────────────────────────────────────────────
describe('a schema with another ID', () => {

  it('is told from schemas that were added, removed or edited', async () => {

    const { file: { catalog } } = await open(), [venue, tam] = catalog.schemas;
    expect(renamed(catalog, withId(catalog, 1, 'tam-sheet'))).toEqual([{ from: 'tam', to: 'tam-sheet' }]);
    expect(renamed(catalog, { schemas: [venue, { ...tam, title: 'New' }, { ...schema('other') }] })).toEqual([]);
    expect(renamed(catalog, { schemas: [venue, schema('other')] })).toEqual([]);

  });

  it('takes its change requests, the links to them and the record along', async () => {

    const { f, ws, file } = await open(), after = withId(file.catalog, 1, 'tam-sheet'), plan = await planRename(ws, file, DEFAULT_PLACES, after);
    expect(plan.moves).toEqual([{ from: `${C}/tam`, to: `${C}/tam-sheet`, files: ['README.md', '1.0.0/SCR-063-a.md', '1.0.0/schema/tam.schema.json'] }]);

    const paths = await saveRename(ws, plan, saving(ws, file, after)), now = all(f);
    expect(Object.keys(now).filter((p) => p.startsWith(`${C}/tam/`))).toEqual([]);
    expect(now[`${C}/README.md`]).toBe('See [tam](tam-sheet/), [one](tam-sheet/1.0.0/SCR-063-a.md#why) and [other](tamper/x.md).\r\n');
    expect(now[`${C}/tam-sheet/README.md`]).toBe(disk[`${C}/tam/README.md`]);
    expect(now[`${C}/tam-sheet/1.0.0/SCR-063-a.md`]).toContain('[index](../README.md) [long way](../README.md)');
    expect(now['tam-schemas/1.0.0/RELEASE-NOTES.md']).toBe(`[SCR-063](../../${C}/tam-sheet/1.0.0/SCR-063-a.md)\n`);
    expect(Object.keys((JSON.parse(now['registry/announced.json']) as { schemas: object }).schemas)).toEqual(['tam-sheet', 'venue-definition']);
    expect(now['registry/catalog.json']).toContain('"tam-sheet"');
    expect(paths).toEqual(expect.arrayContaining([`${C}/tam/README.md`, `${C}/tam-sheet/README.md`, `${C}/README.md`, 'registry/announced.json']));

  });

  it('leaves everything as it was when the catalog cannot be saved', async () => {

    const { f, ws, file } = await open(), before = all(f), plan = await planRename(ws, file, DEFAULT_PLACES, withId(file.catalog, 1, 'tam-sheet'));
    await expect(saveRename(ws, plan, async () => Promise.reject(new Error('locked')))).rejects.toThrow('locked');
    expect(all(f)).toEqual(before);

  });

  it('does not go into a folder that is there already', async () => {

    const { ws, file } = await open({ [`${C}/tam-sheet/notes.txt`]: 'x' });
    await expect(planRename(ws, file, DEFAULT_PLACES, withId(file.catalog, 1, 'tam-sheet'))).rejects.toThrow('Choose another ID');

  });

  it('leaves the change requests of the schema in the settings where they are', async () => {

    const { ws, file } = await open(), plan = await planRename(ws, file, DEFAULT_PLACES, withId(file.catalog, 0, 'venue'));
    expect([plan.moves, plan.changes.map((c) => c.path)]).toEqual([[], ['registry/announced.json']]);

  });

});
