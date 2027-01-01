// ----------------------------------------------------------------------------------
//  Name:    places.test.ts
//  Author:  Mark Casey
//
//  Purpose: Tests the folders in the root folder: remembering them, choosing them, and what is in them.
// ----------------------------------------------------------------------------------

// ── Imports ─────────────────────────────────────────────
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { splitRepoUrl } from '../git/git';
import { DEFAULT_PLACES, joinPath, loadPlaces, lookAtPlaces, savePlaces } from '../places';
import { loadCatalog } from '../registry';
import { pickInside, Workspace } from '../workspace';
import { fakeFolder } from './fake-folder';

// ── Fixtures ───────────────────────────────────────────────
const store = new Map<string, string>();
const CATALOG = '{"schemas":[]}';

beforeEach(() => {

  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });

});

afterEach(() => vi.unstubAllGlobals());

const REPO = {
  'venue-definition-schemas/change-candidates/README.md': '', 'venue-definition-schemas/change-candidates/2.1.0/SCR-004-a.md': '', 'venue-definition-schemas/change-candidates/2.1.0/impact-report.md': '', 'venue-definition-schemas/change-candidates/closed/SCR-017-b.md': '',
  'venue-definition-schemas/2.1.0/venue-definition-schema.json': '{}', 'venue-definition-schemas/3.0.0/venue-definition-schema.json': '{}', 'venue-definition-schemas/drafts/x.json': '{}',
  'registry/catalog.json': CATALOG,
};

// ── Tests ──────────────────────────────────────────────────
describe('places', () => {

  it('are the usual ones until others are saved, and survive nonsense', () => {

    expect(loadPlaces()).toEqual(DEFAULT_PLACES);
    savePlaces({ ...DEFAULT_PLACES, released: 'x-schemas' });
    expect(loadPlaces()).toEqual({ ...DEFAULT_PLACES, released: 'x-schemas' });

    for (const bad of ['{', 'null', '[]', '{"released":3}']) {

      store.set('schema-explorer.places.v1', bad);
      expect(loadPlaces()).toEqual(DEFAULT_PLACES);

    }

  });

  it('do not use the folder for change requests that earlier versions remembered', () => {

    store.set('schema-explorer.places.v1', '{"candidates":"change-candidates","registry":"reg"}');
    expect(loadPlaces()).toEqual({ ...DEFAULT_PLACES, registry: 'reg' });

  });

  it('say what is in each folder, and which is not there', async () => {

    const ws = new Workspace(fakeFolder(REPO).root);
    expect(await lookAtPlaces(ws, '', DEFAULT_PLACES)).toEqual({ registry: { note: 'catalog.json found', ok: true }, released: { note: '2 versions, 2 change requests', ok: true } });
    expect(await lookAtPlaces(ws, '', { registry: 'venue-definition-schemas', released: 'registry' })).toEqual({ registry: { note: 'no catalog.json in it', ok: false }, released: { note: '0 versions, no folder change-candidates', ok: false } });
    expect((await lookAtPlaces(ws, '', { ...DEFAULT_PLACES, released: 'gone' })).released).toBeNull();

    const above = new Workspace(fakeFolder(Object.fromEntries(Object.entries(REPO).map(([k, v]) => [`adf/${k}`, v]))).root);
    expect((await lookAtPlaces(above, 'adf/', DEFAULT_PLACES)).released?.note).toBe('2 versions, 2 change requests');

  });

  it('joins paths, also with the root folder itself', () => {

    expect([joinPath('', 'a/b'), joinPath('x/', 'a'), joinPath('x/', ''), joinPath('', '')]).toEqual(['a/b', 'x/a', 'x', '']);

  });

});

describe('choosing a folder in the root folder', () => {

  const pick = (choose: () => unknown) => vi.stubGlobal('window', { showDirectoryPicker: async () => choose() });

  it('gives its path, and nothing when it is cancelled', async () => {

    const ws = new Workspace(fakeFolder(REPO).root);
    pick(async () => (await ws.folder('venue-definition-schemas/change-candidates/2.1.0'))!.root);
    expect(await pickInside(ws, 'gone')).toBe('venue-definition-schemas/change-candidates/2.1.0');

    pick(() => {

      throw Object.assign(new Error('cancelled'), { name: 'AbortError' });

    });
    expect(await pickInside(ws, '')).toBeNull();

  });

  it('refuses a folder that is somewhere else', async () => {

    const ws = new Workspace(fakeFolder(REPO, 'adf-schemas').root);
    pick(() => fakeFolder({ 'a.json': '{}' }).root);
    await expect(pickInside(ws, '')).rejects.toThrow('inside “adf-schemas”');

  });

});

describe('the registry folder', () => {

  it('can have another name', async () => {

    const ws = new Workspace(fakeFolder({ 'lists/catalog.json': CATALOG }).root);
    expect(await loadCatalog(ws)).toBeNull();
    expect(await loadCatalog(ws, 'lists')).toMatchObject({ path: 'lists/catalog.json', root: '' });

    const top = new Workspace(fakeFolder({ 'catalog.json': CATALOG }).root);
    expect(await loadCatalog(top, '')).toMatchObject({ path: 'catalog.json', root: '' });

  });

});

describe('the repository address', () => {

  it('is split in the owner and the name, for github.com only', () => {

    expect(splitRepoUrl(' https://github.com/owner/adf-schemas.git ')).toEqual({ root: 'https://github.com/owner/', repo: 'adf-schemas.git' });
    expect(splitRepoUrl('https://github.com/owner/adf-schemas/')).toEqual({ root: 'https://github.com/owner/', repo: 'adf-schemas' });
    expect(['https://github.com/owner/', 'https://git.example.com/owner/x', 'http://github.com/o/r', 'https://github.com/o/r/tree/main', ''].map(splitRepoUrl)).toEqual([null, null, null, null, null]);

  });

});
