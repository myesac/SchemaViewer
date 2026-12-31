// ----------------------------------------------------------------------------------
//  Name:    schema-folder.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests which folder the schemas to check with come from.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { schemaOptions } from '../../components/StartPage';
import type { RegistryState } from '../../hooks/use-registry';
import { findDefaultFolder, folderLabel } from '../schema-folder';
import { Workspace } from '../workspace';
import { fakeFolder } from './fake-folder';

const SCHEMA = '{"$schema":"https://json-schema.org/draft/2020-12/schema"}';
const place = (files: Record<string, string>, root = '', name = 'project') => ({ ws: new Workspace(fakeFolder(files, name).root), root });

// ── Tests ──────────────────────────────────────────────────
describe('the default folder', () => {

  it('is found in the registry folder when the data folder does not have it', async () => {

    const data = place({ 'Commair/a.json': '{}' }, '', 'proposed-datafiles');
    const registry = place({ 'adf/proposed-schemas/Commair/x.schema.json': SCHEMA, 'adf/venues/y.schema.json': SCHEMA }, 'adf/');
    const found = await findDefaultFolder([data, registry]);

    expect((await found!.scan()).map((f) => [f.path, f.kind])).toEqual([['x.schema.json', 'schema']]);
    expect(await folderLabel(found!, [data, registry])).toBe('proposed-schemas/Commair');

  });

  it('comes from the open folder first, and can be missing', async () => {

    const open = place({ 'proposed-schemas/Commair/mine.schema.json': SCHEMA }), registry = place({ 'proposed-schemas/Commair/other.schema.json': SCHEMA });

    expect((await (await findDefaultFolder([open, registry]))!.scan())[0].path).toBe('mine.schema.json');
    expect(await findDefaultFolder([place({ 'a.json': '{}' })])).toBeNull();

  });

});

describe('the list of schemas', () => {

  it('names a folder that is elsewhere by its own name, and keeps its files apart', async () => {

    const data = place({ 'x.schema.json': SCHEMA }), other = place({ 'x.schema.json': SCHEMA }, '', 'mine');
    const from = { ws: other.ws, label: await folderLabel(other.ws, [data]) };
    const ids = async (ws: Workspace, f?: typeof from) => schemaOptions(await ws.scan(), f, {} as RegistryState).map((o) => o.id);

    expect(from.label).toBe('mine');
    expect(await ids(data.ws)).toEqual(['x.schema.json']);
    expect(await ids(other.ws, from)).toEqual(['outside:mine/x.schema.json']);

  });

});
