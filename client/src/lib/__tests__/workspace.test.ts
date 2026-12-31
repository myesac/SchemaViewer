// ----------------------------------------------------------------------------------
//  Name:    workspace.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests the local folder workspace and cross-file $ref resolution.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import { resultsJson } from '../results-json';
import { MAX_FILES, Workspace, WORKSPACE_BASE } from '../workspace';
import { baseUriFor, externalDocs, resolveExternal, type External } from '../refs';
import { validateAll } from '../validator';
import { fakeFolder } from './fake-folder';

// ── Fixtures ───────────────────────────────────────────────
const address = JSON.stringify({
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  type: 'object', properties: { city: { type: 'string' } }, required: ['city'],
});
const tagged = JSON.stringify({ $schema: 'https://json-schema.org/draft/2020-12/schema', $id: 'https://example.com/tag', type: 'string', maxLength: 5 });
const person = { type: 'object', properties: { home: { $ref: '../common/address.schema.json' }, tag: { $ref: 'https://example.com/tag' } } };

async function folder() {

  const f = fakeFolder({
    'common/address.schema.json': address,
    'common/tag.json': tagged,
    'people/person.schema.json': JSON.stringify(person),
    'people/alice.json': '{"home":{"city":"Leeds"}}',
    'node_modules/x/package.json': '{}',
    'notes.txt': 'not json',
  });
  const ws = new Workspace(f.root);
  await ws.scan();
  return { ws, text: f.text };

}

// Loads every external document the schema needs, as the app does.
async function loadExternals(ws: Workspace, schema: unknown, base: string | undefined) {

  const ext: Record<string, External> = {};
  let queue = externalDocs(schema, base);

  while (queue.length) {

    const next: string[] = [];

    for (const u of queue) {

      ext[u] = await resolveExternal(u, ws);
      const s = ext[u].schema;

      if (s) {

        next.push(...externalDocs(s, baseUriFor(s, ext[u].path)).filter((x) => !ext[x]));

      }

    }

    queue = next;

  }

  return ext;

}

// ── Tests ──────────────────────────────────────────────────
describe('Workspace', () => {

  it('lists JSON files, skipping node_modules and non-JSON files', async () => {

    const { ws } = await folder();
    expect(ws.files.map((f) => f.path)).toEqual(['common/address.schema.json', 'common/tag.json', 'people/alice.json', 'people/person.schema.json']);

  });

  it('classifies schemas by name or $schema and records $id', async () => {

    const { ws } = await folder();
    const kinds = Object.fromEntries(ws.files.map((f) => [f.path, f.kind]));
    expect(kinds['common/tag.json']).toBe('schema');
    expect(kinds['people/alice.json']).toBe('data');
    expect(ws.files.find((f) => f.path === 'common/tag.json')!.id).toBe('https://example.com/tag');

  });

  it('leaves out exported lists of errors, also large ones, and also when nothing changed', async () => {

    const rows = Array.from({ length: 60_000 }, () => ({ place: 'fleet', problem: 'Expected integer, but got string', line: 1 }));
    const made = { 'a.json': '{"format":"x"}', 'a errors.json': resultsJson([], 'x'), 'big errors (1).json': resultsJson([{ file: 'a.json', errors: rows }], 'x') };
    const ws = new Workspace(fakeFolder(made).root);

    expect(made['big errors (1).json'].length).toBeGreaterThan(5 * 1024 * 1024);
    expect((await ws.scan()).map((f) => f.path)).toEqual(['a.json']);
    expect((await ws.scan()).map((f) => f.path)).toEqual(['a.json']);

  });

  it('lists the sub-folders a file can be saved in', async () => {

    const { ws } = await folder();
    expect(ws.folders).toEqual(['common', 'people']);

  });

  it('writes new files into sub-folders and reads them back', async () => {

    const { ws, text } = await folder();
    await ws.write('people/bob.json', '{"home":{}}');
    expect(text('people/bob.json')).toBe('{"home":{}}');
    expect(await ws.read('people/bob.json')).toBe('{"home":{}}');

  });

  it('keeps the line endings a file already has', async () => {

    const f = fakeFolder({ 'win.json': '{\r\n}\r\n', 'unix.json': '{\n}\n' });
    const ws = new Workspace(f.root);
    expect(await ws.read('win.json')).toBe('{\n}\n');
    await ws.write('win.json', '{\n  "a": 1\n}\n');
    await ws.write('unix.json', '{\n  "a": 1\n}\n');
    expect(f.text('win.json')).toBe('{\r\n  "a": 1\r\n}\r\n');
    expect(f.text('unix.json')).toBe('{\n  "a": 1\n}\n');

  });

});

describe('a very large folder', () => {

  it('says when files were left out', async () => {

    const many = (n: number) => new Workspace(fakeFolder(Object.fromEntries(Array.from({ length: n }, (_, i) => [`${i}.json`, '1']))).root as never);
    const over = many(MAX_FILES + 1), exact = many(MAX_FILES);
    await Promise.all([over.scan(), exact.scan()]);
    expect([over.files.length, over.truncated]).toEqual([MAX_FILES, true]);
    expect([exact.files.length, exact.truncated]).toEqual([MAX_FILES, false]);

  });

});

describe('cross-file $refs', () => {

  it('copes with a relative or broken $id in a schema that has no file', () => {

    expect(externalDocs({ $id: 'person.json', $ref: 'https://example.com/tag' })).toEqual(['https://example.com/tag']);
    expect(externalDocs({ $id: 'http://', $ref: 'other.json' })).toEqual(['unresolvable:other.json']);

  });

  it('gives files without $id a workspace URI', () => {

    expect(baseUriFor({}, 'people/person.schema.json')).toBe(`${WORKSPACE_BASE}people/person.schema.json`);
    expect(baseUriFor({ $id: 'https://x.org/a' }, 'a.json')).toBe('https://x.org/a');
    expect(baseUriFor({}, undefined)).toBeUndefined();

  });

  it('finds relative and $id references', async () => {

    const base = baseUriFor(person, 'people/person.schema.json');
    expect(externalDocs(person, base).sort()).toEqual([`${WORKSPACE_BASE}common/address.schema.json`, 'https://example.com/tag']);

  });

  it('marks relative refs unresolvable for an unsaved schema', () => {

    expect(externalDocs(person)).toContain('unresolvable:../common/address.schema.json');

  });

  it('loads referenced files from the folder', async () => {

    const { ws } = await folder();
    const ext = await loadExternals(ws, person, baseUriFor(person, 'people/person.schema.json'));
    expect(Object.values(ext).every((e) => e.status === 'ok')).toBe(true);
    expect(ext['https://example.com/tag'].path).toBe('common/tag.json');

  });

  it('reports missing files and missing $ids clearly', async () => {

    const { ws } = await folder();
    expect((await resolveExternal(`${WORKSPACE_BASE}nope.json`, ws)).error).toMatch(/not found/);
    expect((await resolveExternal('https://example.com/none', ws)).error).toMatch(/No schema in the open folder/);
    expect((await resolveExternal('https://example.com/tag', null)).error).toMatch(/Open a folder/);

  });

  it('validates data through references to other files', async () => {

    const { ws } = await folder();
    const base = baseUriFor(person, 'people/person.schema.json');
    const ext = await loadExternals(ws, person, base);
    const text = JSON.stringify(person);

    const good = validateAll(text, '{"home":{"city":"Leeds"},"tag":"abc"}', '2020-12', ext, base);
    expect(good.schemaProblems.filter((p) => p.severity === 'error')).toEqual([]);
    expect(good.dataValid).toBe(true);

    const bad = validateAll(text, '{"home":{},"tag":"far too long"}', '2020-12', ext, base);
    expect(bad.dataValid).toBe(false);
    expect(bad.dataProblems.length).toBe(2);

  });

});
