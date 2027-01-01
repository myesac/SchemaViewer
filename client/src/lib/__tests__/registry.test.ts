// ----------------------------------------------------------------------------------
//  Name:    registry.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests reading, checking, saving and adding to the ADF registry.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import {
  addDraft, checkCatalog, compareVersions, findMissing, loadCatalog, needsAttention, nextVersion, otherVersion, promote, saveCatalog, schemaLike, serializeCatalog, versionDefaults, writeRelease, type Catalog, type Promotion,
} from '../registry';
import { Workspace } from '../workspace';
import { fakeFolder } from './fake-folder';

// ── Fixtures ───────────────────────────────────────────────
const catalog: Catalog = {
  generated: '2026-01-01T00:00:00Z', custom: 'kept', repo_url: 'https://git.example.com/schemas',
  schemas: [{
    id: 'venue', title: 'Venue', latest_version: '2.0.0', latest_major: 'v2', source_path: 'venue-schemas', extra: 1,
    subscribers: [{ name: 'Ada', email: 'ada@example.com' }],
    versions: [
      { version: '2.0.0', major: 'v2', source_path: 'venue-schemas/2.0.0/venue.json', git_tag: 'venue/v2.0.0', released: '2026-09-02', examples: [] },
      { version: '0.1.0', major: 'v0.1', source_path: 'venue-schemas/0.1.0', deprecated: true },
    ],
  }],
};
const original = `${JSON.stringify(catalog, null, '\t')}\n`;
const files = { 'registry/catalog.json': original, 'venue-schemas/2.0.0/venue.json': '{}' };

const open = (f: Record<string, string>) => {

  const folder = fakeFolder(f);
  return { ws: new Workspace(folder.root, false), text: folder.text };

};

const promotion: Promotion = { schema: 0, details: { id: '', title: '' }, version: '2.1.0', released: '2026-12-30', breaking: false, latest: true, subscribers: catalog.schemas[0].subscribers };
const messages = (c: Catalog) => checkCatalog(c, new Set()).map((i) => `${i.severity}: ${i.message}`);

// ── Tests ──────────────────────────────────────────────────
describe('a schema that is not released yet', () => {

  const withDraft = addDraft(catalog, { id: 'tam-sheet', title: 'TAM Sheet', subscribers: [{ name: 'Bob', email: 'bob@example.com' }] });

  it('is added as a draft without problems, and keeps the others', () => {

    expect(messages(withDraft)).toEqual(messages(catalog));
    expect(withDraft.schemas[0]).toBe(catalog.schemas[0]);
    expect(withDraft.schemas[1]).toMatchObject({ status: 'draft', source_path: 'tam-sheet-schemas', versions: [] });

  });

  it('becomes stable with its first release only', () => {

    const first = promote(withDraft, { ...promotion, schema: 1, version: '1.0.0', subscribers: withDraft.schemas[1].subscribers });
    expect(first.schemas[1]).toMatchObject({ status: 'stable', latest_version: '1.0.0', subscribers: [{ name: 'Bob' }] });

    const beta = { ...first, schemas: first.schemas.map((s) => ({ ...s, status: 'draft' })) };
    expect(promote(beta, { ...promotion, schema: 1, version: '1.1.0' }).schemas[1].status).toBe('draft');

  });

  it('is found again by its ID, its file or its title', () => {

    expect(['TAM Sheet.schema.json', 'work/tam-sheet.json', 'venue.json', 'other.json'].map((n) => schemaLike(withDraft, n))).toEqual([1, 1, 0, -1]);
    expect([schemaLike(withDraft, 'x.json', 'tam sheet'), schemaLike(withDraft, 'x.json', 'New'), schemaLike(withDraft, 'Untitled', undefined)]).toEqual([1, -1, -1]);

  });

});

describe('writing a release', () => {

  const ok = async () => undefined;

  const fail = async () => {

    throw new Error('catalog');

  };

  it('puts the schema file back when the catalog cannot be saved', async () => {

    const { ws, text } = open({ 'a.json': 'old' });
    await expect(writeRelease(ws, 'a.json', 'new', true, fail)).rejects.toThrow('catalog');
    await expect(writeRelease(ws, 'b.json', 'new', false, fail)).rejects.toThrow('catalog');
    expect(text('a.json')).toBe('old');
    expect(await ws.has('b.json')).toBe(false);

  });

  it('replaces a file only when that was agreed', async () => {

    const { ws, text } = open({ 'a.json': 'old' });
    await expect(writeRelease(ws, 'a.json', 'new', false, ok)).rejects.toThrow('already exists');
    expect(text('a.json')).toBe('old');
    await writeRelease(ws, 'a.json', 'new', true, ok);
    expect(text('a.json')).toBe('new');

  });

  const examples = [{ path: 'v/1.0.0/examples/AAL.json', content: 'a' }, { path: 'v/1.0.0/examples/ACA.json', content: 'b' }];

  it('releases the examples with the schema, and takes them all back when that fails', async () => {

    const { ws, text } = open({ 'v/1.0.0/examples/ACA.json': 'old' });
    await expect(writeRelease(ws, 'v/1.0.0/a.json', 'new', false, ok, examples)).rejects.toThrow('ACA.json already exists');
    await expect(writeRelease(ws, 'v/1.0.0/a.json', 'new', true, fail, examples)).rejects.toThrow('catalog');
    expect([await ws.list('v/1.0.0'), await ws.list('v/1.0.0/examples'), text('v/1.0.0/examples/ACA.json')]).toEqual([[], ['ACA.json'], 'old']);
    await writeRelease(ws, 'v/1.0.0/a.json', 'new', true, ok, examples);
    expect([text('v/1.0.0/a.json'), text('v/1.0.0/examples/AAL.json'), text('v/1.0.0/examples/ACA.json')]).toEqual(['new', 'a', 'b']);

  });

  it('writes the release notes with it, but never over others', async () => {

    const { ws, text } = open({ 'v/1.0.0/a.json': 'old' }), notes = [{ path: 'v/1.0.0/NOTES.md', content: 'notes' }];
    await expect(writeRelease(ws, 'v/1.0.0/a.json', 'new', true, fail, examples, notes)).rejects.toThrow('catalog');
    expect([text('v/1.0.0/a.json'), await ws.list('v/1.0.0')]).toEqual(['old', ['a.json']]);
    await writeRelease(ws, 'v/1.0.0/a.json', 'new', true, ok, examples, notes);
    await expect(writeRelease(ws, 'v/1.0.0/a.json', 'newer', true, ok, examples, notes)).rejects.toThrow('NOTES.md is there already');
    expect([text('v/1.0.0/a.json'), text('v/1.0.0/NOTES.md')]).toEqual(['new', 'notes']);

  });

  it('does not mix the examples with files of something else', async () => {

    const { ws } = open({ 'v/1.0.0/examples/BAW.json': '{}' });
    await expect(writeRelease(ws, 'v/1.0.0/a.json', 'new', true, ok, examples)).rejects.toThrow('BAW.json');
    expect(await ws.has('v/1.0.0/a.json')).toBe(false);

  });

  it('changes nothing when the existing file cannot be read', async () => {

    const { ws, text } = open({ 'a.json': 'old' });

    ws.read = async () => {

      throw new Error('unreadable');

    };

    await expect(writeRelease(ws, 'a.json', 'new', true, fail)).rejects.toThrow('unreadable');
    expect(text('a.json')).toBe('old');

  });

});

describe('catalog file', () => {

  it('reads the catalog and finds missing schema files', async () => {

    const { ws } = open(files);
    const f = await loadCatalog(ws);
    expect(f!.catalog).toEqual(catalog);
    expect([...await findMissing(ws, f!)]).toEqual(['venue-schemas/0.1.0']);

  });

  it('finds the catalog one folder down, skipping other catalogs', async () => {

    const f = await loadCatalog(open({ 'definitions/registry/catalog.json': '{"airlines":[]}', 'schemas/registry/catalog.json': original }).ws);
    expect(f!.root).toBe('schemas/');

  });

  it('returns null without a catalog and names a broken one', async () => {

    expect(await loadCatalog(open({ 'a.json': '{}' }).ws)).toBeNull();
    await expect(loadCatalog(open({ 'registry/catalog.json': '{' }).ws)).rejects.toThrow(/registry\/catalog\.json/);

  });

  it('keeps unknown fields and the formatting', () => {

    expect(serializeCatalog(catalog, original)).toBe(original);
    const crlf = original.replace(/\n/g, '\r\n');
    expect(serializeCatalog(catalog, crlf)).toBe(crlf);

  });

  it('saves, but not over changes made by another program', async () => {

    const { ws, text } = open(files);
    const f = (await loadCatalog(ws))!;
    const saved = await saveCatalog(ws, f, { ...f.catalog, title: 'New' });
    expect(JSON.parse(text('registry/catalog.json')!).title).toBe('New');
    await saveCatalog(ws, saved, catalog);
    await expect(saveCatalog(ws, saved, catalog)).rejects.toThrow(/changed by another program/);

  });

});

describe('versions', () => {

  it('orders and increments versions', () => {

    expect(['1.10.0', '1.2.0', '2.0.0-beta.1', '2.0.0'].sort(compareVersions)).toEqual(['1.2.0', '1.10.0', '2.0.0-beta.1', '2.0.0']);
    expect([nextVersion('1.2.3', 'major'), nextVersion('1.2.3', 'minor'), nextVersion('1.2.3', 'patch'), nextVersion(undefined, 'patch')]).toEqual(['2.0.0', '1.3.0', '1.2.4', '1.0.0']);

  });

  it('follows the pattern of the other versions', () => {

    expect(versionDefaults(catalog, catalog.schemas[0], '3.0.0')).toEqual({ major: 'v3', git_tag: 'venue/v3.0.0',
      source_path: 'venue-schemas/3.0.0/venue.json', url: 'https://git.example.com/schemas/tree/main/venue-schemas/3.0.0/venue.json' });

  });

});

describe('needsAttention', () => {

  it('makes one item of what one correction solves, and puts errors first', () => {

    const [v2] = catalog.schemas[0].versions;
    const wrong = { ...v2, version: '3.0.0', major: 'v2' };
    const bad = { ...catalog, schemas: [{ ...catalog.schemas[0], versions: [wrong, v2] }, { ...catalog.schemas[0], id: '', versions: [v2] }] };
    const list = needsAttention(checkCatalog(bad, new Set()));
    expect(list.map((a) => [a.schema, a.severity, a.version, a.messages.length, a.fix?.fix])).toEqual([
      [1, 'error', undefined, 1, undefined],
      [0, 'warning', '3.0.0', 3, 'fill'],
      [0, 'warning', '3.0.0', 1, undefined],
    ]);

  });

  it('offers to make a version the latest when nothing else is wrong with it', () => {

    const old = { ...catalog, schemas: [{ ...catalog.schemas[0], latest_version: '0.1.0' }] };
    expect(needsAttention(checkCatalog(old, new Set())).map((a) => [a.version, a.fix?.fix])).toEqual([['2.0.0', 'latest']]);

  });

  it('is empty for a good catalog', () => {

    expect(needsAttention(checkCatalog(catalog, new Set()))).toEqual([]);

  });

});

describe('checkCatalog', () => {

  const change = (c: object) => ({ ...catalog, schemas: [{ ...catalog.schemas[0], ...c }] });
  const [v2] = catalog.schemas[0].versions;

  it('accepts a good catalog', () => {

    expect(messages(catalog)).toEqual([]);

  });

  it('reports duplicates, a wrong latest version and entries that point to another version', () => {

    expect(messages(change({ versions: [v2, v2] }))).toContain('error: Version 2.0.0 is listed twice');
    expect(messages(change({ latest_version: '9.0.0' }))[0]).toMatch(/^error: The latest version is set to 9\.0\.0/);
    const m = messages(change({ versions: [{ ...v2, version: '3.0.0' }, v2] }));
    expect(m).toContain('warning: 3.0.0 points to the 2.0.0 file');
    expect(otherVersion({ version: '3.0.0', source_path: 'x-schemas/2.0.0/x.json' })).toBe('2.0.0');
    expect(otherVersion({ version: '2.0.0', source_path: 'x-schemas/2.0.0/x.json' })).toBeUndefined();
    expect(m).toContain('warning: 3.0.0 is newer than the version marked as latest (2.0.0)');

  });

  it('reports bad and repeated subscribers', () => {

    const m = messages(change({ subscribers: [{ name: 'Ada', email: 'ada@x.org' }, { name: 'A', email: 'ADA@x.org' }, { name: 'Bob', email: 'bob' }] }));
    expect(m).toEqual(['error: Bob needs a valid email address', 'error: ada@x.org is listed twice']);

  });

});

describe('promote', () => {

  it('adds a version to a schema, newest first', () => {

    const s = promote(catalog, promotion).schemas[0];
    expect(s.versions.map((v) => v.version)).toEqual(['2.1.0', '2.0.0', '0.1.0']);
    expect(s).toMatchObject({ latest_version: '2.1.0', latest_major: 'v2', extra: 1 });
    expect(messages(promote(catalog, promotion))).toEqual([]);

  });

  it('leaves the latest version alone when asked to', () => {

    expect(promote(catalog, { ...promotion, version: '1.0.0', latest: false }).schemas[0]).toMatchObject({ latest_version: '2.0.0' });

  });

  it('adds a new schema', () => {

    const c = promote(catalog, { ...promotion, schema: null, details: { id: 'airline', title: 'Airline', source_path: 'airline-schemas' }, version: '1.0.0' });
    expect(c.schemas[1]).toMatchObject({ id: 'airline', latest_version: '1.0.0', versions: [{ source_path: 'airline-schemas/1.0.0/airline-schema.json' }] });
    expect(messages(c)).toEqual([]);

  });

});
